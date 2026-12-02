import express, { type Request, type Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import type { Db } from '../db.js';
import { GalatApi } from '../http/errors.js';
import {
  ambilSesi,
  bacaCookie,
  buatSesi,
  hashToken,
  hapusSesi,
  namaCookie,
  pasangCookie,
  wajibMasuk,
  type OpsiSesi,
} from '../http/session.js';
import { log } from '../log.js';
import { buatHash, cekKebijakanSandi, cocokSandi, SANDI_MAKS } from './sandi.js';

/**
 * T-010 Autentikasi (FR-1, FR-2, FR-3, FR-62, US-001).
 *   POST /api/auth/login            {email, sandi}            → 200 {user, csrf} + cookie sesi
 *   POST /api/auth/logout                                      → 204
 *   GET  /api/auth/me                                          → 200 {user, csrf}
 *   POST /api/auth/change-password  {sandiLama, sandiBaru}     → 200 {ok}
 *   POST /api/auth/notice-ack                                  → 200 {noticeAckAt}
 * Kunci akun (FR-3): 5 gagal dalam jendela 15 menit → terkunci 15 menit, tercatat di audit.data_changes.
 * Selama terkunci sandi tidak diperiksa sama sekali (tebakan tidak berguna) dan hitungan tidak bertambah.
 */
export const BATAS_GAGAL = 5;
export const JENDELA_MENIT = 15;
export const KUNCI_MENIT = 15;

const Email = z.string().trim().toLowerCase().email().max(254);
const SkemaLogin = z.object({ email: Email, sandi: z.string().min(1).max(SANDI_MAKS) });
const SkemaGanti = z.object({
  sandiLama: z.string().min(1).max(SANDI_MAKS),
  sandiBaru: z.string().max(SANDI_MAKS * 2),
});

function urai<T>(skema: z.ZodType<T>, badan: unknown): T {
  const h = skema.safeParse(badan ?? {});
  if (h.success) return h.data;
  const fields: Record<string, string> = {};
  for (const i of h.error.issues) fields[i.path.join('.') || '_'] ??= 'Isian tidak valid';
  throw new GalatApi('VALIDATION_FAILED', 'Isian tidak valid', fields);
}

interface BarisUser {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  aktif: boolean;
  sisa_kunci: number | null;
}

/** Catatan audit manual untuk tabel auth (skema auth tidak memakai trigger fn_audit). Tanpa nilai rahasia. */
async function audit(
  c: pg.PoolClient | Db,
  actor: string | null,
  userId: string,
  changed: string[],
  baru: Record<string, unknown>,
  lama: Record<string, unknown> | null = null,
): Promise<void> {
  await c.query(
    `INSERT INTO audit.data_changes(actor_id, table_name, row_id, op, old_data, new_data, changed)
     VALUES ($1, 'auth.users', $2, 'U', $3, $4, $5)`,
    [actor, userId, lama, baru, changed],
  );
}

const galatKunci = (detik: number) => {
  const menit = Math.max(1, Math.ceil(detik / 60));
  return new GalatApi(
    'ACCOUNT_LOCKED',
    `Akun terkunci sementara karena terlalu banyak percobaan gagal. Coba lagi dalam ${menit} menit.`,
  );
};

/**
 * Mencatat satu kegagalan dalam transaksi (baris dikunci FOR UPDATE — percobaan serentak berurutan).
 * Mengembalikan detik sisa kunci bila akun (sudah/baru) terkunci, selain itu null.
 */
async function catatGagal(
  db: Db,
  userId: string,
  ip: string | undefined,
  sumber: string,
): Promise<number | null> {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query<{ failed_count: number; masih_jendela: boolean; sisa_kunci: number | null }>(
      `SELECT failed_count,
              failed_since IS NOT NULL AND failed_since > now() - make_interval(mins => $2) AS masih_jendela,
              CASE WHEN locked_until > now() THEN ceil(extract(epoch FROM locked_until - now()))::int END AS sisa_kunci
         FROM auth.users WHERE id = $1 FOR UPDATE`,
      [userId, JENDELA_MENIT],
    );
    const b = r.rows[0];
    if (!b) {
      await c.query('ROLLBACK');
      return null;
    }
    if (b.sisa_kunci !== null) {
      await c.query('COMMIT');
      return b.sisa_kunci;
    }
    const n = b.masih_jendela ? b.failed_count + 1 : 1;
    if (n >= BATAS_GAGAL) {
      const k = await c.query<{ locked_until: Date }>(
        `UPDATE auth.users SET failed_count = 0, failed_since = NULL,
                locked_until = now() + make_interval(mins => $2)
          WHERE id = $1 RETURNING locked_until`,
        [userId, KUNCI_MENIT],
      );
      await audit(
        c,
        null,
        userId,
        ['locked_until', 'failed_count'],
        {
          locked_until: k.rows[0]?.locked_until,
          alasan: `gagal_${BATAS_GAGAL}x_${JENDELA_MENIT}menit`,
          sumber,
          ip: ip ?? null,
        },
        { failed_count: b.failed_count },
      );
      await c.query('COMMIT');
      log.warn('akun dikunci', { userId, ip, sumber });
      return KUNCI_MENIT * 60;
    }
    await c.query(
      `UPDATE auth.users SET failed_count = $2,
              failed_since = CASE WHEN $3::boolean THEN failed_since ELSE now() END
        WHERE id = $1`,
      [userId, n, b.masih_jendela],
    );
    await c.query('COMMIT');
    return null;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

async function profil(db: Db, userId: string) {
  const r = await db.query<{
    id: string;
    email: string;
    display_name: string;
    is_framework_admin: boolean;
    admin: boolean;
    employee_id: string | null;
    notice_ack_at: Date | null;
  }>(
    `SELECT u.id, u.email, u.is_framework_admin, u.notice_ack_at,
            coalesce((SELECT e.full_name FROM ds_monitoring.employees e
                       WHERE e.user_id = u.id AND e.deleted_at IS NULL LIMIT 1), u.display_name) AS display_name,
            (u.is_framework_admin OR EXISTS (
               SELECT 1 FROM studio.user_roles ur JOIN studio.app_roles ar ON ar.id = ur.role_id
                WHERE ur.user_id = u.id AND ar.code = 'admin' AND ar.deleted_at IS NULL)) AS admin,
            (SELECT e.id FROM ds_monitoring.employees e
              WHERE e.user_id = u.id AND e.deleted_at IS NULL AND e.is_active LIMIT 1) AS employee_id
       FROM auth.users u WHERE u.id = $1`,
    [userId],
  );
  const b = r.rows[0];
  if (!b) throw new GalatApi('UNAUTHENTICATED', 'Silakan masuk terlebih dahulu');
  return {
    id: b.id,
    email: b.email,
    nama: b.display_name,
    peran: b.admin ? ('admin' as const) : ('staff' as const),
    adminFramework: b.is_framework_admin,
    employeeId: b.employee_id,
    noticeAckAt: b.notice_ack_at ? b.notice_ack_at.toISOString() : null,
    perluPersetujuan: b.notice_ack_at === null,
  };
}

function sesiWajib(res: express.Response) {
  const s = ambilSesi(res);
  if (!s) throw new GalatApi('UNAUTHENTICATED', 'Silakan masuk terlebih dahulu');
  return s;
}

const bungkus =
  (fn: (req: Request, res: express.Response) => Promise<void>): express.RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

export function ruteAuth(db: Db, o: OpsiSesi, batasLogin: express.RequestHandler): Router {
  const r = express.Router();

  r.post(
    '/api/auth/login',
    batasLogin,
    bungkus(async (req, res) => {
      const { email, sandi } = urai(SkemaLogin, req.body);
      const q = await db.query<BarisUser>(
        `SELECT id, email, display_name, password_hash, (is_active AND deleted_at IS NULL) AS aktif,
                CASE WHEN locked_until > now() THEN ceil(extract(epoch FROM locked_until - now()))::int END AS sisa_kunci
           FROM auth.users WHERE email = $1`,
        [email],
      );
      const u = q.rows[0];
      const SALAH = new GalatApi('UNAUTHENTICATED', 'Email atau kata sandi salah');
      if (!u || !u.aktif) {
        await cocokSandi(null, sandi); // samakan waktu jawaban
        log.info('login gagal', { alasan: u ? 'nonaktif' : 'tidak_ada', ip: req.ip });
        throw SALAH;
      }
      if (u.sisa_kunci !== null) {
        res.setHeader('Retry-After', String(u.sisa_kunci));
        throw galatKunci(u.sisa_kunci);
      }
      if (!(await cocokSandi(u.password_hash, sandi))) {
        const sisa = await catatGagal(db, u.id, req.ip, 'login');
        log.info('login gagal', { alasan: 'sandi', userId: u.id, ip: req.ip });
        if (sisa !== null) {
          res.setHeader('Retry-After', String(sisa));
          throw galatKunci(sisa);
        }
        throw SALAH;
      }
      // Berhasil: hitungan direset; sesi lama di peramban ini dibuang (cegah fiksasi sesi); token baru.
      await db.query(
        `UPDATE auth.users SET failed_count = 0, failed_since = NULL, locked_until = NULL, last_seen_at = now()
          WHERE id = $1`,
        [u.id],
      );
      const lama = bacaCookie(req, namaCookie(o.https));
      if (lama) await db.query('DELETE FROM auth.sessions WHERE id_hash = $1', [hashToken(lama)]);
      const s = await buatSesi(db, o, u.id, req.ip, req.get('user-agent'));
      pasangCookie(res, o, s.token, s.kedaluwarsa);
      log.info('login berhasil', { userId: u.id, ip: req.ip });
      res.json({ user: await profil(db, u.id), csrf: s.csrf });
    }),
  );

  r.post(
    '/api/auth/logout',
    bungkus(async (req, res) => {
      await hapusSesi(db, o, req, res);
      res.status(204).end();
    }),
  );

  r.get(
    '/api/auth/me',
    wajibMasuk,
    bungkus(async (_req, res) => {
      const s = sesiWajib(res);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ user: await profil(db, s.userId), csrf: s.csrf });
    }),
  );

  r.post(
    '/api/auth/change-password',
    wajibMasuk,
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const { sandiLama, sandiBaru } = urai(SkemaGanti, req.body);
      const q = await db.query<{ email: string; password_hash: string; sisa_kunci: number | null }>(
        `SELECT email, password_hash,
                CASE WHEN locked_until > now() THEN ceil(extract(epoch FROM locked_until - now()))::int END AS sisa_kunci
           FROM auth.users WHERE id = $1`,
        [s.userId],
      );
      const u = q.rows[0];
      if (!u) throw new GalatApi('UNAUTHENTICATED', 'Silakan masuk terlebih dahulu');
      if (u.sisa_kunci !== null) throw galatKunci(u.sisa_kunci);
      if (!(await cocokSandi(u.password_hash, sandiLama))) {
        const sisa = await catatGagal(db, s.userId, req.ip, 'ganti_sandi');
        if (sisa !== null) {
          // terkunci lewat ganti sandi: semua sesi pengguna diputus (sesi mungkin dibajak)
          await db.query('DELETE FROM auth.sessions WHERE user_id = $1', [s.userId]);
          throw galatKunci(sisa);
        }
        throw new GalatApi('VALIDATION_FAILED', 'Kata sandi lama salah', {
          sandiLama: 'Kata sandi lama salah',
        });
      }
      const pesan = cekKebijakanSandi(sandiBaru, u.email);
      if (pesan) throw new GalatApi('VALIDATION_FAILED', pesan, { sandiBaru: pesan });
      if (sandiBaru === sandiLama) {
        const p = 'Kata sandi baru harus berbeda dari yang lama';
        throw new GalatApi('VALIDATION_FAILED', p, { sandiBaru: p });
      }
      const h = await buatHash(sandiBaru);
      const c = await db.connect();
      try {
        await c.query('BEGIN');
        await c.query(
          `UPDATE auth.users SET password_hash = $2, failed_count = 0, failed_since = NULL,
                  updated_at = now(), updated_by = $1, row_version = row_version + 1
            WHERE id = $1`,
          [s.userId, h],
        );
        // sesi lain pengguna ini diputus; sesi yang sedang dipakai tetap
        const d = await c.query('DELETE FROM auth.sessions WHERE user_id = $1 AND id_hash <> $2', [
          s.userId,
          s.idHash,
        ]);
        await audit(c, s.userId, s.userId, ['password_hash'], { sesi_lain_diputus: d.rowCount ?? 0 });
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK').catch(() => undefined);
        throw e;
      } finally {
        c.release();
      }
      log.info('sandi diganti', { userId: s.userId });
      res.json({ ok: true });
    }),
  );

  r.post(
    '/api/auth/notice-ack',
    wajibMasuk,
    bungkus(async (_req, res) => {
      const s = sesiWajib(res);
      const c = await db.connect();
      let waktu: Date | undefined;
      try {
        await c.query('BEGIN');
        const u = await c.query<{ notice_ack_at: Date }>(
          `UPDATE auth.users SET notice_ack_at = now(), updated_at = now(), updated_by = $1,
                  row_version = row_version + 1
            WHERE id = $1 AND notice_ack_at IS NULL RETURNING notice_ack_at`,
          [s.userId],
        );
        waktu = u.rows[0]?.notice_ack_at;
        if (waktu) await audit(c, s.userId, s.userId, ['notice_ack_at'], { notice_ack_at: waktu });
        else {
          const ada = await c.query<{ notice_ack_at: Date }>(
            'SELECT notice_ack_at FROM auth.users WHERE id = $1',
            [s.userId],
          );
          waktu = ada.rows[0]?.notice_ack_at;
        }
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK').catch(() => undefined);
        throw e;
      } finally {
        c.release();
      }
      res.json({ noticeAckAt: waktu ? waktu.toISOString() : null });
    }),
  );

  return r;
}
