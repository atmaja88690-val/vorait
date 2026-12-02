import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import type { Db, KonteksDb } from '../db.js';
import { GalatApi } from './errors.js';

/**
 * Sesi di auth.sessions (Design §3.1, FR-2): token acak 32 byte di cookie; DB hanya menyimpan sha256(token).
 * Cookie: httpOnly + Secure + SameSite=Lax; nama berawalan __Host- saat HTTPS (wajib Secure, Path=/, tanpa Domain).
 * CSRF: token per sesi, dikirim klien di header X-CSRF-Token untuk metode selain GET/HEAD/OPTIONS.
 */
export interface Sesi {
  userId: string;
  /** sha256(token) — kunci baris auth.sessions untuk sesi ini */
  idHash: Buffer;
  csrf: string;
  nama: string;
  ktx: KonteksDb;
}

export interface OpsiSesi {
  https: boolean;
  ttlJam: number;
  idleMenit: number;
}

export const namaCookie = (https: boolean) => (https ? '__Host-vora_sid' : 'vora_sid');
export const hashToken = (token: string): Buffer => createHash('sha256').update(token).digest();
const hash = hashToken;

export function bacaCookie(req: Request, nama: string): string | null {
  const h = req.headers.cookie;
  if (!h) return null;
  for (const bagian of h.split(';')) {
    const i = bagian.indexOf('=');
    if (i < 0) continue;
    if (bagian.slice(0, i).trim() === nama) {
      const v = bagian.slice(i + 1).trim();
      return /^[A-Za-z0-9_-]{43}$/.test(v) ? v : null;
    }
  }
  return null;
}

export async function buatSesi(
  db: Db,
  o: OpsiSesi,
  userId: string,
  ip: string | undefined,
  ua: string | undefined,
): Promise<{ token: string; csrf: string; kedaluwarsa: Date }> {
  const token = randomBytes(32).toString('base64url');
  const csrf = randomBytes(32).toString('base64url');
  const r = await db.query<{ expires_at: Date }>(
    `INSERT INTO auth.sessions (id_hash, user_id, csrf_token, ip, user_agent, expires_at)
     VALUES ($1, $2, $3, $4::inet, $5, now() + make_interval(hours => $6)) RETURNING expires_at`,
    [hash(token), userId, csrf, ip ?? null, (ua ?? '').slice(0, 400) || null, o.ttlJam],
  );
  const b = r.rows[0];
  if (!b) throw new Error('gagal membuat sesi');
  return { token, csrf, kedaluwarsa: b.expires_at };
}

export function pasangCookie(res: Response, o: OpsiSesi, token: string, kedaluwarsa: Date): void {
  res.cookie(namaCookie(o.https), token, {
    httpOnly: true,
    secure: o.https,
    sameSite: 'lax',
    path: '/',
    expires: kedaluwarsa,
  });
}

export async function hapusSesi(db: Db, o: OpsiSesi, req: Request, res: Response): Promise<void> {
  const token = bacaCookie(req, namaCookie(o.https));
  if (token) await db.query('DELETE FROM auth.sessions WHERE id_hash = $1', [hash(token)]);
  res.clearCookie(namaCookie(o.https), { httpOnly: true, secure: o.https, sameSite: 'lax', path: '/' });
}

/** Memuat sesi bila cookie sah; sesi kedaluwarsa/menganggur/pengguna nonaktif dianggap tidak ada. */
export function muatSesi(db: Db, o: OpsiSesi): RequestHandler {
  return async (req, res, next) => {
    try {
      const token = bacaCookie(req, namaCookie(o.https));
      if (!token) return next();
      const r = await db.query<{
        user_id: string;
        csrf_token: string;
        display_name: string;
        admin: boolean;
        employee_id: string | null;
        perlu_segar: boolean;
      }>(
        `SELECT s.user_id, s.csrf_token,
                coalesce((SELECT e.full_name FROM ds_monitoring.employees e
                           WHERE e.user_id = u.id AND e.deleted_at IS NULL LIMIT 1), u.display_name) AS display_name,
                (u.is_framework_admin OR EXISTS (
                   SELECT 1 FROM studio.user_roles ur JOIN studio.app_roles ar ON ar.id = ur.role_id
                    WHERE ur.user_id = u.id AND ar.code = 'admin' AND ar.deleted_at IS NULL)) AS admin,
                (SELECT e.id FROM ds_monitoring.employees e
                  WHERE e.user_id = u.id AND e.deleted_at IS NULL AND e.is_active LIMIT 1) AS employee_id,
                s.last_seen_at < now() - interval '5 minutes' AS perlu_segar
           FROM auth.sessions s JOIN auth.users u ON u.id = s.user_id
          WHERE s.id_hash = $1 AND s.expires_at > now()
            AND s.last_seen_at > now() - make_interval(mins => $2)
            AND u.is_active AND u.deleted_at IS NULL`,
        [hash(token), o.idleMenit],
      );
      const b = r.rows[0];
      if (!b) return next();
      if (b.perlu_segar)
        await db.query('UPDATE auth.sessions SET last_seen_at = now() WHERE id_hash = $1', [hash(token)]);
      const sesi: Sesi = {
        userId: b.user_id,
        idHash: hash(token),
        csrf: b.csrf_token,
        nama: b.display_name,
        ktx: { userId: b.user_id, role: b.admin ? 'admin' : 'staff', employeeId: b.employee_id },
      };
      res.locals['sesi'] = sesi;
      res.locals['userId'] = b.user_id;
      next();
    } catch (e) {
      next(e);
    }
  };
}

export const ambilSesi = (res: Response): Sesi | undefined => res.locals['sesi'] as Sesi | undefined;

export const wajibMasuk: RequestHandler = (_req, res, next) => {
  next(ambilSesi(res) ? undefined : new GalatApi('UNAUTHENTICATED', 'Silakan masuk terlebih dahulu'));
};

const AMAN = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF (Design §4): untuk metode selain GET/HEAD/OPTIONS —
 *  1) header Origin, bila ada, harus salah satu asal yang diizinkan (PUBLIC_ORIGIN + PUBLIC_ORIGIN_EXTRA);
 *  2) badan harus JSON (menutup jalur <form> lintas situs);
 *  3) bila ada sesi, X-CSRF-Token wajib sama dengan token sesi.
 * Tanpa sesi tidak ada yang dilindungi; rute yang butuh sesi menolak dengan 401 lewat wajibMasuk.
 * POST /api/auth/login dibebaskan dari butir 3 (T-010): login tidak memakai wewenang sesi lama dan
 * justru menggantinya — tanpa pengecualian ini, peramban yang masih bercookie sah tidak bisa login ulang.
 * Butir 1 dan 2 tetap berlaku untuk login.
 */
const TANPA_TOKEN = new Set(['/api/auth/login']);

export function cekCsrf(publicOrigin: string | string[]): RequestHandler {
  const asal = new Set(
    (Array.isArray(publicOrigin) ? publicOrigin : [publicOrigin]).map((u) => new URL(u).origin),
  );
  return (req, res, next) => {
    if (AMAN.has(req.method)) return next();
    const origin = req.headers.origin;
    if (origin && !asal.has(origin))
      return next(new GalatApi('CSRF_FAILED', 'Asal permintaan tidak diizinkan'));
    const panjang = Number(req.headers['content-length'] ?? 0);
    if ((panjang > 0 || req.headers['transfer-encoding']) && !req.is('application/json')) {
      return next(new GalatApi('UNSUPPORTED_MEDIA_TYPE', 'Badan permintaan harus application/json'));
    }
    const sesi = ambilSesi(res);
    if (!sesi || (req.method === 'POST' && TANPA_TOKEN.has(req.path))) return next();
    const kiriman = req.get('x-csrf-token') ?? '';
    const a = Buffer.from(kiriman);
    const b = Buffer.from(sesi.csrf);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return next(new GalatApi('CSRF_FAILED', 'Token CSRF tidak ada atau tidak cocok'));
    }
    next();
  };
}

/** Pembersihan sesi kedaluwarsa (dipanggil berkala oleh server). */
export async function bersihkanSesi(db: Db): Promise<number> {
  const r = await db.query(`DELETE FROM auth.sessions WHERE expires_at < now() - interval '1 day'`);
  return r.rowCount ?? 0;
}
