import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import http from 'node:http';
import express from 'express';
import pg from 'pg';
import { ADMIN, siapkanDb, type DbUji } from '../../../db/test/bantu.js';
import { buatApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { denganTx } from '../src/db.js';
import { petakanGalatPg } from '../src/http/errors.js';
import { ambilSesi, buatSesi, wajibMasuk } from '../src/http/session.js';

/** T-009: kerangka API terhadap PostgreSQL 16 nyata (DB uji meniru server). */
describe('T-009 kerangka API', { skip: !ADMIN && 'UJI_PG_ADMIN_URL tidak diisi' }, () => {
  let d: DbUji;
  let pool: pg.Pool;
  let server: http.Server;
  let dasar = '';
  let config: Config;
  const ORIGIN = 'https://kegiatan-it.duckdns.org:5926';
  let userId = '';
  let empId = '';

  const ujiRute = () => {
    const r = express.Router();
    r.post('/api/_uji/tulis', wajibMasuk, async (req, res, next) => {
      try {
        const ktx = req.query['tanpaKonteks'] ? null : (ambilSesi(res)?.ktx ?? null);
        const row = await denganTx(pool, ktx, async (c) => {
          const q = await c.query(
            `INSERT INTO ds_monitoring.positions(name) VALUES ($1) RETURNING id, created_by,
               current_setting('app.role', true) AS role, current_setting('app.employee_id', true) AS emp`,
            [String((req.body as { nama?: string }).nama ?? 'x')],
          );
          return q.rows[0];
        });
        res.json(row);
      } catch (e) {
        next(e);
      }
    });
    return r;
  };

  before(async () => {
    d = await siapkanDb('uji_api');
    const u = await d.admin.query(
      `INSERT INTO auth.users(email, display_name, password_hash) VALUES ('ani@vora.local','Ani','x') RETURNING id`,
    );
    userId = u.rows[0].id;
    const e = await d.admin.query(
      `INSERT INTO ds_monitoring.employees(user_id, full_name) VALUES ($1, 'Ani') RETURNING id`,
      [userId],
    );
    empId = e.rows[0].id;
    config = {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: 0,
      PUBLIC_ORIGIN: ORIGIN,
      PUBLIC_ORIGIN_EXTRA: [],
      TLS_CERT: '',
      TLS_KEY: '',
      PG_HOST: process.env['UJI_PG_HOST'] ?? '/tmp',
      PG_PORT: Number(process.env['UJI_PG_PORT'] ?? 55432),
      PG_DATABASE: d.nama,
      PG_USER: 'mon_app',
      PG_PASSWORD_FILE: '',
      PG_PASSWORD: process.env['UJI_PW_MON_APP'] ?? 'uji_mon_app',
      PG_POOL_MAX: 4,
      SESSION_TTL_JAM: 12,
      SESSION_IDLE_MENIT: 120,
      RATE_LIMIT_PER_MENIT: 600,
      LOGIN_LIMIT_PER_MENIT: 20,
      LOG_LEVEL: 'error',
    };
    pool = new pg.Pool({
      host: config.PG_HOST,
      port: config.PG_PORT,
      database: d.nama,
      user: 'mon_app',
      password: config.PG_PASSWORD,
      max: 4,
    });
    const { app } = buatApp({ config, db: pool, rute: [ujiRute()] });
    server = http.createServer(app).listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    dasar = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  after(async () => {
    await new Promise((r) => server.close(r));
    await pool.end();
    await d.hapus();
  });

  const opsi = { https: false, ttlJam: 12, idleMenit: 120 };
  async function sesiBaru() {
    const s = await buatSesi(pool, opsi, userId, '10.0.0.5', 'uji');
    return { ...s, cookie: `vora_sid=${s.token}` };
  }
  const post = (path: string, body: string, h: Record<string, string> = {}) =>
    fetch(dasar + path, { method: 'POST', body, headers: { 'content-type': 'application/json', ...h } });

  test('health: 200, DB ok, header keamanan, tanpa x-powered-by', async () => {
    const r = await fetch(`${dasar}/api/health`);
    assert.equal(r.status, 200);
    const b = (await r.json()) as { ok: boolean; db: string; tz: string };
    assert.equal(b.ok, true);
    assert.equal(b.db, 'ok');
    assert.equal(b.tz, 'Asia/Makassar');
    assert.match(r.headers.get('content-security-policy') ?? '', /script-src 'self'/);
    assert.doesNotMatch(r.headers.get('content-security-policy') ?? '', /unsafe-inline/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('x-powered-by'), null);
    assert.equal(r.headers.get('strict-transport-security'), null); // HSTS hanya saat HTTPS
    assert.match(r.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/);
  });

  test('galat berformat §6: 404, JSON rusak 400, badan > 1 MB 413, bukan JSON 415', async () => {
    const r404 = await fetch(`${dasar}/api/tidak-ada`);
    assert.equal(r404.status, 404);
    assert.deepEqual(await r404.json(), { error: { code: 'NOT_FOUND', message: 'Rute tidak ditemukan' } });
    assert.equal((await post('/api/_uji/tulis', '{rusak')).status, 400);
    const besar = JSON.stringify({ nama: 'x'.repeat(1024 * 1024 + 10) });
    const r413 = await post('/api/_uji/tulis', besar);
    assert.equal(r413.status, 413);
    assert.equal(((await r413.json()) as { error: { code: string } }).error.code, 'PAYLOAD_TOO_LARGE');
    const r415 = await fetch(`${dasar}/api/_uji/tulis`, {
      method: 'POST',
      body: 'nama=x',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    assert.equal(r415.status, 415);
  });

  test('sesi: token di-hash di DB; tanpa sesi 401; tanpa/beda CSRF 403; Origin asing 403', async () => {
    const s = await sesiBaru();
    const row = await d.admin.query(
      `SELECT id_hash, csrf_token FROM auth.sessions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [userId],
    );
    assert.deepEqual(row.rows[0].id_hash, createHash('sha256').update(s.token).digest());
    assert.notEqual(row.rows[0].id_hash.toString('base64url'), s.token);
    assert.equal(row.rows[0].csrf_token.length, 43);

    assert.equal((await post('/api/_uji/tulis', '{}')).status, 401);
    const tanpa = await post('/api/_uji/tulis', '{}', { cookie: s.cookie });
    assert.equal(tanpa.status, 403);
    assert.equal(((await tanpa.json()) as { error: { code: string } }).error.code, 'CSRF_FAILED');
    assert.equal(
      (await post('/api/_uji/tulis', '{}', { cookie: s.cookie, 'x-csrf-token': 'a'.repeat(43) })).status,
      403,
    );
    const asing = await post('/api/_uji/tulis', '{}', {
      cookie: s.cookie,
      'x-csrf-token': s.csrf,
      origin: 'https://jahat.example',
    });
    assert.equal(asing.status, 403);
  });

  test('tulis sah: konteks SET LOCAL terpasang, audit mencatat pelaku, konteks tidak bocor ke koneksi berikutnya', async () => {
    const s = await sesiBaru();
    const r = await post('/api/_uji/tulis', JSON.stringify({ nama: 'Teknisi' }), {
      cookie: s.cookie,
      'x-csrf-token': s.csrf,
      origin: ORIGIN,
    });
    assert.equal(r.status, 200);
    const b = (await r.json()) as { id: string; created_by: string; role: string; emp: string };
    assert.deepEqual([b.created_by, b.role, b.emp], [userId, 'staff', empId]);
    const a = await d.admin.query(`SELECT actor_id, op FROM audit.data_changes WHERE row_id = $1`, [b.id]);
    assert.deepEqual(a.rows, [{ actor_id: userId, op: 'I' }]);
    // semua koneksi pool: konteks kosong setelah transaksi selesai
    for (let i = 0; i < 4; i++) {
      const q = await pool.query(`SELECT coalesce(current_setting('app.user_id', true), '') AS u`);
      assert.equal(q.rows[0].u, '');
    }
  });

  test('tulis tanpa konteks ditolak DB (VR001) dan disamarkan sebagai 500 tanpa bocoran', async () => {
    const s = await sesiBaru();
    const r = await post('/api/_uji/tulis?tanpaKonteks=1', '{}', {
      cookie: s.cookie,
      'x-csrf-token': s.csrf,
    });
    assert.equal(r.status, 500);
    assert.deepEqual(await r.json(), { error: { code: 'INTERNAL', message: 'Terjadi kesalahan di server' } });
  });

  test('sesi kedaluwarsa, menganggur, atau pengguna nonaktif → 401', async () => {
    const kasus = [
      `UPDATE auth.sessions SET expires_at = now() - interval '1 minute' WHERE id_hash = $1`,
      `UPDATE auth.sessions SET last_seen_at = now() - interval '3 hours' WHERE id_hash = $1`,
    ];
    for (const sql of kasus) {
      const s = await sesiBaru();
      await d.admin.query(sql, [createHash('sha256').update(s.token).digest()]);
      assert.equal(
        (await post('/api/_uji/tulis', '{}', { cookie: s.cookie, 'x-csrf-token': s.csrf })).status,
        401,
      );
    }
    const s = await sesiBaru();
    await d.admin.query(`UPDATE auth.users SET is_active = false WHERE id = $1`, [userId]);
    try {
      assert.equal(
        (await post('/api/_uji/tulis', '{}', { cookie: s.cookie, 'x-csrf-token': s.csrf })).status,
        401,
      );
    } finally {
      await d.admin.query(`UPDATE auth.users SET is_active = true WHERE id = $1`, [userId]);
    }
  });

  test('batas laju per IP: permintaan ke-11 dari IP yang sama → 429 + Retry-After', async () => {
    const { app } = buatApp({ config: { ...config, RATE_LIMIT_PER_MENIT: 10 }, db: pool });
    const srv = http.createServer(app).listen(0, '127.0.0.1');
    await new Promise((r) => srv.once('listening', r));
    try {
      const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/api/tidak-ada`;
      const kode: number[] = [];
      for (let i = 0; i < 11; i++) kode.push((await fetch(url)).status);
      assert.deepEqual(kode.slice(0, 10), Array(10).fill(404));
      const r = await fetch(url);
      assert.equal(r.status, 429);
      assert.ok(Number(r.headers.get('retry-after')) > 0);
    } finally {
      await new Promise((r) => srv.close(r));
    }
  });

  test('mode HTTPS: HSTS dipasang', async () => {
    const { app } = buatApp({
      config: { ...config, TLS_CERT: '/tidak/dipakai', TLS_KEY: '/tidak/dipakai' },
      db: pool,
    });
    const srv = http.createServer(app).listen(0, '127.0.0.1');
    await new Promise((r) => srv.once('listening', r));
    try {
      const r = await fetch(`http://127.0.0.1:${(srv.address() as AddressInfo).port}/api/health`);
      assert.equal(r.headers.get('strict-transport-security'), 'max-age=31536000');
    } finally {
      await new Promise((r) => srv.close(r));
    }
  });

  test('pemetaan galat PostgreSQL → §6', () => {
    const k = (code: string) => petakanGalatPg({ code, message: 'm' })?.code;
    assert.equal(k('23505'), 'CONFLICT');
    assert.equal(k('23514'), 'VALIDATION_FAILED');
    assert.equal(k('VR003'), 'BUSINESS_RULE');
    assert.equal(k('42501'), 'FORBIDDEN');
    assert.equal(k('55P03'), 'LOCK_TIMEOUT');
    assert.equal(k('57014'), 'QUERY_TIMEOUT');
    assert.equal(k('VR001'), undefined); // bug server → 500
    assert.equal(petakanGalatPg(new Error('biasa')), null);
  });
});
