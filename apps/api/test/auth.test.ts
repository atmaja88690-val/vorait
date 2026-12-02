import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import http from 'node:http';
import pg from 'pg';
import { ADMIN, siapkanDb, type DbUji } from '../../../db/test/bantu.js';
import { buatApp } from '../src/app.js';
import { buatHash, cekKebijakanSandi, cocokSandi } from '../src/auth/sandi.js';
import type { Config } from '../src/config.js';

/** T-010: autentikasi terhadap PostgreSQL 16 nyata (DB uji meniru server). */
describe('T-010 autentikasi', { skip: !ADMIN && 'UJI_PG_ADMIN_URL tidak diisi' }, () => {
  let d: DbUji;
  let pool: pg.Pool;
  const servers: http.Server[] = [];
  let dasar = ''; // app mode HTTPS (cookie __Host-, Secure) dilayani lewat http lokal
  let dasarLaju = ''; // app dengan batas login 3/menit
  const ORIGIN = 'https://kegiatan-it.duckdns.org:5926';
  const SANDI = 'Sandi-Uji-Vora-2026';
  const ids: Record<string, string> = {};

  async function jalankan(c: Config): Promise<string> {
    const { app } = buatApp({ config: c, db: pool });
    const s = http.createServer(app).listen(0, '127.0.0.1');
    await new Promise((r) => s.once('listening', r));
    servers.push(s);
    return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  }

  before(async () => {
    d = await siapkanDb('uji_auth');
    const h = await buatHash(SANDI);
    for (const [k, email, aktif] of [
      ['budi', 'budi@vora.local', true],
      ['kunci', 'kunci@vora.local', true],
      ['ganti', 'ganti@vora.local', true],
      ['ack', 'ack@vora.local', true],
      ['mati', 'mati@vora.local', false],
      ['jendela', 'jendela@vora.local', true],
    ] as const) {
      const r = await d.admin.query(
        `INSERT INTO auth.users(email, display_name, password_hash, is_active) VALUES ($1, $2, $3, $4) RETURNING id`,
        [email, k, h, aktif],
      );
      ids[k] = r.rows[0].id;
    }
    const config: Config = {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: 0,
      PUBLIC_ORIGIN: ORIGIN,
      PUBLIC_ORIGIN_EXTRA: [],
      TLS_CERT: 'mode-https-uji', // hanya membuat app berperilaku HTTPS (cookie Secure, HSTS)
      TLS_KEY: 'mode-https-uji',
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
      LOGIN_LIMIT_PER_MENIT: 100,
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
    dasar = await jalankan(config);
    dasarLaju = await jalankan({ ...config, LOGIN_LIMIT_PER_MENIT: 3 });
  });
  after(async () => {
    for (const s of servers) await new Promise((r) => s.close(r));
    await pool.end();
    await d.hapus();
  });

  const post = (path: string, body: unknown, h: Record<string, string> = {}, base = dasar) =>
    fetch(base + path, {
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...h },
    });
  const login = (email: string, sandi: string, h: Record<string, string> = {}) =>
    post('/api/auth/login', { email, sandi }, h);
  const kode = async (r: Response) => ((await r.json()) as { error: { code: string } }).error.code;

  async function masuk(email: string, sandi = SANDI) {
    const r = await login(email, sandi);
    assert.equal(r.status, 200, `login ${email}`);
    const sc = r.headers.get('set-cookie') ?? '';
    const token = /__Host-vora_sid=([A-Za-z0-9_-]{43})/.exec(sc)?.[1] ?? '';
    const b = (await r.json()) as { csrf: string; user: Record<string, unknown> };
    return { cookie: `__Host-vora_sid=${token}`, csrf: b.csrf, user: b.user, sc };
  }

  test('kebijakan sandi & hash argon2id', async () => {
    assert.match(await buatHash(SANDI), /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    assert.equal(cekKebijakanSandi('pendek'), 'Kata sandi minimal 12 karakter');
    assert.equal(cekKebijakanSandi('aaaaaaaaaaaaaa'), 'Kata sandi terlalu seragam');
    assert.equal(cekKebijakanSandi(' Sandi-Panjang-1'), 'Kata sandi tidak boleh diawali atau diakhiri spasi');
    assert.equal(
      cekKebijakanSandi('xx-budi-2026-xx', 'budi@vora.local'),
      'Kata sandi tidak boleh memuat nama email',
    );
    assert.equal(cekKebijakanSandi(SANDI, 'budi@vora.local'), null);
    assert.equal(await cocokSandi(null, SANDI), false);
    assert.equal(await cocokSandi('bukan-hash', SANDI), false);
  });

  test('login berhasil: cookie httpOnly + Secure + SameSite=Lax + __Host-, me berisi profil & CSRF', async () => {
    const s = await masuk('Budi@Vora.Local');
    assert.match(s.sc, /^__Host-vora_sid=[A-Za-z0-9_-]{43};/);
    assert.match(s.sc, /; HttpOnly/i);
    assert.match(s.sc, /; Secure/i);
    assert.match(s.sc, /; SameSite=Lax/i);
    assert.match(s.sc, /; Path=\//);
    assert.doesNotMatch(s.sc, /Domain=/i);
    assert.equal(s.user['email'], 'budi@vora.local');
    assert.equal(s.user['peran'], 'staff');
    assert.equal(s.user['perluPersetujuan'], true);
    assert.equal(s.csrf.length, 43);
    const me = await fetch(`${dasar}/api/auth/me`, { headers: { cookie: s.cookie } });
    assert.equal(me.status, 200);
    assert.equal(me.headers.get('cache-control'), 'no-store');
    const b = (await me.json()) as { csrf: string; user: { id: string } };
    assert.deepEqual([b.csrf, b.user.id], [s.csrf, ids['budi']]);
    assert.equal((await fetch(`${dasar}/api/auth/me`)).status, 401);
    // badan login tidak pernah memuat hash
    assert.doesNotMatch(JSON.stringify(s.user), /argon2/);
  });

  test('salah sandi, email tak dikenal, akun nonaktif → 401 dengan pesan yang sama', async () => {
    const jawab = [];
    for (const [e, p] of [
      ['budi@vora.local', 'salah-salah-salah'],
      ['tidak-ada@vora.local', SANDI],
      ['mati@vora.local', SANDI],
    ] as const) {
      const r = await login(e, p);
      assert.equal(r.status, 401);
      jawab.push(await r.json());
    }
    assert.deepEqual(jawab[0], jawab[1]);
    assert.deepEqual(jawab[1], jawab[2]);
    assert.equal((await login('bukan-email', SANDI)).status, 422);
    await d.admin.query(`UPDATE auth.users SET failed_count = 0, failed_since = NULL WHERE id = $1`, [
      ids['budi'],
    ]);
  });

  test('POST tanpa CSRF → 403 (logout, change-password, notice-ack); Origin asing → 403', async () => {
    const s = await masuk('budi@vora.local');
    for (const p of ['/api/auth/logout', '/api/auth/change-password', '/api/auth/notice-ack']) {
      const r = await post(p, {}, { cookie: s.cookie });
      assert.equal(r.status, 403, p);
      assert.equal(await kode(r), 'CSRF_FAILED');
    }
    const asing = await post(
      '/api/auth/login',
      { email: 'budi@vora.local', sandi: SANDI },
      { origin: 'https://jahat.example' },
    );
    assert.equal(asing.status, 403);
  });

  test('kunci akun: 5 gagal dalam 15 menit → 423 15 menit, sandi benar pun ditolak, tercatat di audit', async () => {
    for (let i = 1; i <= 4; i++)
      assert.equal((await login('kunci@vora.local', `salah-${i}-xxxxxx`)).status, 401);
    const r5 = await login('kunci@vora.local', 'salah-5-xxxxxx');
    assert.equal(r5.status, 423);
    assert.equal(await kode(r5), 'ACCOUNT_LOCKED');
    assert.ok(Number(r5.headers.get('retry-after')) > 800);
    const benar = await login('kunci@vora.local', SANDI);
    assert.equal(benar.status, 423, 'sandi benar ditolak selama terkunci');
    const u = await d.admin.query(
      `SELECT failed_count, locked_until > now() + interval '14 minutes' AS kunci_15 FROM auth.users WHERE id = $1`,
      [ids['kunci']],
    );
    assert.deepEqual(u.rows[0], { failed_count: 0, kunci_15: true });
    const a = await d.admin.query(
      `SELECT actor_id, op, changed, new_data->>'alasan' AS alasan, new_data->>'sumber' AS sumber
         FROM audit.data_changes WHERE table_name = 'auth.users' AND row_id = $1`,
      [ids['kunci']],
    );
    assert.deepEqual(a.rows, [
      {
        actor_id: null,
        op: 'U',
        changed: ['locked_until', 'failed_count'],
        alasan: 'gagal_5x_15menit',
        sumber: 'login',
      },
    ]);
    // kunci berakhir → sandi benar diterima, hitungan bersih
    await d.admin.query(`UPDATE auth.users SET locked_until = now() - interval '1 second' WHERE id = $1`, [
      ids['kunci'],
    ]);
    await masuk('kunci@vora.local');
    const z = await d.admin.query(
      `SELECT failed_count, failed_since, locked_until FROM auth.users WHERE id = $1`,
      [ids['kunci']],
    );
    assert.deepEqual(z.rows[0], { failed_count: 0, failed_since: null, locked_until: null });
  });

  test('jendela 15 menit: kegagalan lama tidak ikut dihitung', async () => {
    await d.admin.query(
      `UPDATE auth.users SET failed_count = 4, failed_since = now() - interval '16 minutes' WHERE id = $1`,
      [ids['jendela']],
    );
    assert.equal((await login('jendela@vora.local', 'salah-salah-xx')).status, 401);
    const u = await d.admin.query(
      `SELECT failed_count, failed_since > now() - interval '1 minute' AS baru FROM auth.users WHERE id = $1`,
      [ids['jendela']],
    );
    assert.deepEqual(u.rows[0], { failed_count: 1, baru: true });
  });

  test('ganti sandi: lama salah 422, kebijakan 422, sukses memutus sesi lain, sandi lama tak berlaku, audit', async () => {
    const a = await masuk('ganti@vora.local');
    const b = await masuk('ganti@vora.local');
    const h = { cookie: a.cookie, 'x-csrf-token': a.csrf };
    const salah = await post(
      '/api/auth/change-password',
      { sandiLama: 'keliru-keliru-1', sandiBaru: 'Baru-Sandi-2026x' },
      h,
    );
    assert.equal(salah.status, 422);
    assert.deepEqual(Object.keys(((await salah.json()) as { error: { fields: object } }).error.fields), [
      'sandiLama',
    ]);
    const pendek = await post('/api/auth/change-password', { sandiLama: SANDI, sandiBaru: 'pendek' }, h);
    assert.equal(pendek.status, 422);
    const sama = await post('/api/auth/change-password', { sandiLama: SANDI, sandiBaru: SANDI }, h);
    assert.equal(sama.status, 422);
    const ok = await post(
      '/api/auth/change-password',
      { sandiLama: SANDI, sandiBaru: 'Baru-Sandi-2026x' },
      h,
    );
    assert.equal(ok.status, 200);
    assert.equal(
      (await fetch(`${dasar}/api/auth/me`, { headers: { cookie: a.cookie } })).status,
      200,
      'sesi ini tetap',
    );
    assert.equal(
      (await fetch(`${dasar}/api/auth/me`, { headers: { cookie: b.cookie } })).status,
      401,
      'sesi lain diputus',
    );
    assert.equal((await login('ganti@vora.local', SANDI)).status, 401);
    await masuk('ganti@vora.local', 'Baru-Sandi-2026x');
    const au = await d.admin.query(
      `SELECT actor_id, changed, new_data ? 'password_hash' AS bocor FROM audit.data_changes
        WHERE row_id = $1 AND 'password_hash' = ANY(changed)`,
      [ids['ganti']],
    );
    assert.deepEqual(au.rows, [{ actor_id: ids['ganti'], changed: ['password_hash'], bocor: false }]);
  });

  test('notice-ack (FR-62): tercatat sekali, idempoten, terlihat di me', async () => {
    const s = await masuk('ack@vora.local');
    const h = { cookie: s.cookie, 'x-csrf-token': s.csrf };
    const r1 = await post('/api/auth/notice-ack', undefined, h);
    assert.equal(r1.status, 200);
    const w1 = ((await r1.json()) as { noticeAckAt: string }).noticeAckAt;
    assert.match(w1, /^\d{4}-\d\d-\d\dT/);
    const r2 = await post('/api/auth/notice-ack', undefined, h);
    assert.equal(((await r2.json()) as { noticeAckAt: string }).noticeAckAt, w1);
    const me = (await (await fetch(`${dasar}/api/auth/me`, { headers: { cookie: s.cookie } })).json()) as {
      user: { perluPersetujuan: boolean };
    };
    assert.equal(me.user.perluPersetujuan, false);
    const a = await d.admin.query(
      `SELECT count(*)::int AS n FROM audit.data_changes WHERE row_id = $1 AND 'notice_ack_at' = ANY(changed)`,
      [ids['ack']],
    );
    assert.equal(a.rows[0].n, 1);
  });

  test('logout menghapus sesi; login ulang mengganti token lama (cegah fiksasi sesi)', async () => {
    const s = await masuk('budi@vora.local');
    const ulang = await login('budi@vora.local', SANDI, { cookie: s.cookie });
    assert.equal(ulang.status, 200);
    assert.equal(
      (await fetch(`${dasar}/api/auth/me`, { headers: { cookie: s.cookie } })).status,
      401,
      'token lama mati',
    );
    const t = /__Host-vora_sid=([A-Za-z0-9_-]{43})/.exec(ulang.headers.get('set-cookie') ?? '')?.[1];
    const csrf = ((await ulang.json()) as { csrf: string }).csrf;
    const c = `__Host-vora_sid=${t}`;
    const out = await post('/api/auth/logout', undefined, { cookie: c, 'x-csrf-token': csrf });
    assert.equal(out.status, 204);
    assert.match(out.headers.get('set-cookie') ?? '', /__Host-vora_sid=;/);
    assert.equal((await fetch(`${dasar}/api/auth/me`, { headers: { cookie: c } })).status, 401);
  });

  test('batas laju login per IP → 429', async () => {
    const st = [];
    for (let i = 0; i < 4; i++)
      st.push((await post('/api/auth/login', { email: 'x@vora.local', sandi: 'y' }, {}, dasarLaju)).status);
    assert.deepEqual(st, [401, 401, 401, 429]);
  });
});
