import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import http from 'node:http';
import pg from 'pg';
import { ADMIN, siapkanDb, type DbUji } from '../../../db/test/bantu.js';
import { buatApp } from '../src/app.js';
import { buatHash } from '../src/auth/sandi.js';
import type { Config } from '../src/config.js';

/** MVP: alur Administrator & Staf terhadap PostgreSQL nyata (trigger, RLS, audit aktif). */
describe(
  'MVP standup · kalender · proyek · papan · admin',
  { skip: !ADMIN && 'UJI_PG_ADMIN_URL tidak diisi' },
  () => {
    let d: DbUji;
    let pool: pg.Pool;
    let srv: http.Server;
    let dasar = '';
    const ORIGIN = 'https://kegiatan-it.duckdns.org:5926';
    const SANDI_ADMIN = 'Kopi-Pagi-Bali-2026';
    let hari = '';

    type Sesi = { cookie: string; csrf: string };
    let adm: Sesi;
    let staf: Sesi;
    const id: Record<string, string> = {};

    const minta = async (s: Sesi | null, metode: string, path: string, badan?: unknown) => {
      const h: Record<string, string> = { origin: ORIGIN };
      if (s) {
        h['cookie'] = s.cookie;
        h['x-csrf-token'] = s.csrf;
      }
      if (badan !== undefined) h['content-type'] = 'application/json';
      const r = await fetch(dasar + path, {
        method: metode,
        headers: h,
        body: badan === undefined ? null : JSON.stringify(badan),
      });
      const teks = await r.text();
      return { status: r.status, j: teks ? JSON.parse(teks) : null, r };
    };
    async function masuk(email: string, sandi: string): Promise<Sesi> {
      const r = await minta(null, 'POST', '/api/auth/login', { email, sandi });
      assert.equal(r.status, 200, `login ${email}: ${JSON.stringify(r.j)}`);
      const t = /__Host-vora_sid=([A-Za-z0-9_-]{43})/.exec(r.r.headers.get('set-cookie') ?? '')?.[1];
      return { cookie: `__Host-vora_sid=${t}`, csrf: r.j.csrf };
    }

    before(async () => {
      d = await siapkanDb('uji_mvp');
      await d.admin.query(
        `INSERT INTO auth.users(email, display_name, password_hash, is_framework_admin) VALUES ('admin@vora.local','Administrator',$1,true)`,
        [await buatHash(SANDI_ADMIN)],
      );
      hari = (await d.admin.query(`SELECT ds_monitoring.fn_today()::text AS d`)).rows[0].d;
      const config: Config = {
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: 0,
        PUBLIC_ORIGIN: ORIGIN,
        PUBLIC_ORIGIN_EXTRA: ['https://bsiint03.tail2f6b73.ts.net:10000'],
        TLS_CERT: 'mode-https-uji',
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
        RATE_LIMIT_PER_MENIT: 6000,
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
      const { app } = buatApp({ config, db: pool });
      srv = http.createServer(app).listen(0, '127.0.0.1');
      await new Promise((r) => srv.once('listening', r));
      dasar = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
      adm = await masuk('admin@vora.local', SANDI_ADMIN);
    });
    after(async () => {
      await new Promise((r) => srv.close(r));
      await pool.end();
      await d.hapus();
    });

    test('asal tambahan (Funnel) diterima untuk login; asal lain tetap 403', async () => {
      const lewat = await fetch(`${dasar}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://bsiint03.tail2f6b73.ts.net:10000' },
        body: JSON.stringify({ email: 'admin@vora.local', sandi: SANDI_ADMIN }),
      });
      assert.equal(lewat.status, 200);
      const asing = await fetch(`${dasar}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://bsiint03.tail2f6b73.ts.net:8443' },
        body: JSON.stringify({ email: 'admin@vora.local', sandi: SANDI_ADMIN }),
      });
      assert.equal(asing.status, 403, 'port lain = asal lain');
    });

    test('rute MVP wajib masuk; /api tak dikenal tetap 404', async () => {
      assert.equal((await minta(null, 'GET', '/api/ref')).status, 401);
      assert.equal((await minta(null, 'GET', '/api/projects')).status, 401);
      assert.equal((await minta(null, 'GET', '/api/tidak-ada')).status, 404);
      // gerbang bersama: semua jalur di bawah awalan MVP menolak tanpa sesi, termasuk yang tak dikenal
      assert.equal((await minta(null, 'GET', '/api/admin/tidak-ada')).status, 401);
      assert.equal((await minta(null, 'GET', '/api/admin/link-self')).status, 401);
      assert.equal((await minta(null, 'POST', '/api/admin/link-self', { nama: 'x' })).status, 401);
      assert.equal((await minta(null, 'GET', '/api/calendar/apa-saja')).status, 401);
    });

    test('admin: tim (+ jenis item bawaan), karyawan baru dengan akun, tautkan akun admin sendiri', async () => {
      const t = await minta(adm, 'POST', '/api/admin/teams', {
        code: 'web',
        name: 'Web & Aplikasi',
        metode: 'scrum',
      });
      assert.equal(t.status, 201, JSON.stringify(t.j));
      id['tim'] = t.j.id;
      const jenis = await d.admin.query(
        `SELECT code FROM ds_monitoring.item_types WHERE team_id = $1 ORDER BY code`,
        [id['tim']],
      );
      assert.deepEqual(
        jenis.rows.map((x) => x.code),
        ['BUG', 'STORY', 'SUPPORT', 'TASK'],
      );
      const lemah = await minta(adm, 'POST', '/api/admin/employees', {
        nama: 'Kadek',
        email: 'kadek@vora.local',
        sandiAwal: 'pendek',
      });
      assert.equal(lemah.status, 422);
      const k = await minta(adm, 'POST', '/api/admin/employees', {
        nama: 'Kadek Staf',
        email: 'Kadek@Vora.Local',
        sandiAwal: 'Sandi-Awal-Uji-2026',
        timIds: [id['tim']],
      });
      assert.equal(k.status, 201, JSON.stringify(k.j));
      id['kadek'] = k.j.id;
      const a = await minta(adm, 'POST', '/api/admin/employees', {
        nama: 'Admin Vora',
        email: 'admin@vora.local',
        timIds: [id['tim']],
      });
      assert.equal(a.status, 201, JSON.stringify(a.j));
      id['adminEmp'] = a.j.id;
      assert.equal(
        (await minta(adm, 'POST', '/api/admin/link-self', { nama: 'Lagi' })).status,
        409,
        'sudah tertaut',
      );
      const ganda = await minta(adm, 'POST', '/api/admin/employees', {
        nama: 'X',
        email: 'kadek@vora.local',
      });
      assert.equal(ganda.status, 409);
      const daftar = await minta(adm, 'GET', '/api/admin/employees');
      assert.equal(daftar.j.karyawan.length, 2);
      assert.deepEqual(daftar.j.akunTanpaKaryawan, []);
      staf = await masuk('kadek@vora.local', 'Sandi-Awal-Uji-2026');
      const ref = await minta(staf, 'GET', '/api/ref');
      assert.equal(ref.j.saya.employeeId, id['kadek']);
      assert.equal(ref.j.saya.peran, 'staff');
      assert.equal(ref.j.saya.nama, 'Kadek Staf');
      const me = await minta(adm, 'GET', '/api/auth/me');
      assert.equal(me.j.user.nama, 'Admin Vora', 'nama karyawan tertaut menggantikan nama akun');
      assert.equal(ref.j.status.filter((s: { metode: string }) => s.metode === 'scrum').length, 6);
      assert.equal((await minta(staf, 'GET', '/api/admin/teams')).status, 403);
      assert.equal(
        (await minta(staf, 'POST', '/api/admin/teams', { code: 'HW', name: 'HW', metode: 'kanban' })).status,
        403,
      );
    });

    test('standup: staf isi miliknya; tanggal depan ditolak; staf tak melihat milik orang; admin melihat semua + belum isi', async () => {
      const s1 = await minta(staf, 'PUT', '/api/standup', {
        date: hari,
        kemarin: 'pasang AP',
        hariIni: 'kabel lantai 2',
        hambatan: 'menunggu switch',
      });
      assert.equal(s1.status, 200, JSON.stringify(s1.j));
      const s2 = await minta(staf, 'PUT', '/api/standup', {
        date: hari,
        kemarin: 'pasang AP',
        hariIni: 'kabel lantai 2 & 3',
        hambatan: '',
      });
      assert.equal(s2.status, 200);
      const besok = (await d.admin.query(`SELECT (ds_monitoring.fn_today() + 1)::text AS d`)).rows[0].d;
      assert.equal(
        (await minta(staf, 'PUT', '/api/standup', { date: besok, kemarin: '', hariIni: 'x', hambatan: '' }))
          .status,
        422,
      );
      await minta(adm, 'PUT', '/api/standup', { date: hari, kemarin: 'a', hariIni: 'b', hambatan: '' });
      const lihatStaf = await minta(staf, 'GET', `/api/standup?date=${hari}`);
      assert.deepEqual(
        lihatStaf.j.standup.map((l: { nama: string }) => l.nama),
        ['Kadek Staf'],
      );
      assert.equal(lihatStaf.j.standup[0].hari_ini, 'kabel lantai 2 & 3');
      const lihatAdmin = await minta(adm, 'GET', `/api/standup?date=${hari}`);
      assert.equal(lihatAdmin.j.standup.length, 2);
      const au = await d.admin.query(
        `SELECT count(*)::int AS n, bool_and(actor_id = (SELECT id FROM auth.users WHERE email = 'kadek@vora.local')) AS pelaku
         FROM audit.data_changes WHERE table_name = 'ds_monitoring.daily_logs' AND row_id = $1`,
        [s1.j.id],
      );
      assert.deepEqual(au.rows[0], { n: 2, pelaku: true });
    });

    test('kalender: buat/ubah/hapus milik sendiri; milik orang 403; aturan cuti & insiden', async () => {
      const ref = (await minta(staf, 'GET', '/api/ref')).j;
      const kat = (code: string) => ref.kategori.find((k: { code: string }) => k.code === code).id;
      const e1 = await minta(staf, 'POST', '/api/calendar/events', {
        kategoriId: kat('kerja_proyek'),
        tanggal: hari,
        sepanjangHari: false,
        mulaiMenit: 540,
        durasiMenit: 90,
        judul: 'Tarik kabel',
      });
      assert.equal(e1.status, 201, JSON.stringify(e1.j));
      const orang = await minta(staf, 'POST', '/api/calendar/events', {
        karyawanId: id['adminEmp'],
        kategoriId: kat('rapat'),
        tanggal: hari,
        sepanjangHari: true,
        judul: 'x',
      });
      assert.equal(orang.status, 403);
      const cutiJam = await minta(staf, 'POST', '/api/calendar/events', {
        kategoriId: kat('cuti'),
        tanggal: hari,
        sepanjangHari: false,
        mulaiMenit: 0,
        durasiMenit: 60,
        judul: 'cuti',
      });
      assert.equal(cutiJam.status, 422);
      const cutiBentrok = await minta(staf, 'POST', '/api/calendar/events', {
        kategoriId: kat('cuti'),
        tanggal: hari,
        sepanjangHari: true,
        judul: 'cuti',
      });
      assert.equal(cutiBentrok.status, 422, 'VR003: cuti bentrok dengan kegiatan rencana di hari yang sama');
      const lewat = await minta(staf, 'POST', '/api/calendar/events', {
        kategoriId: kat('rapat'),
        tanggal: hari,
        sepanjangHari: false,
        mulaiMenit: 1410,
        durasiMenit: 60,
        judul: 'x',
      });
      assert.equal(lewat.status, 422);
      const ubah = await minta(staf, 'PATCH', `/api/calendar/events/${e1.j.id}`, {
        kategoriId: kat('kerja_proyek'),
        tanggal: hari,
        sepanjangHari: false,
        mulaiMenit: 600,
        durasiMenit: 120,
        judul: 'Tarik kabel L2',
        status: 'done',
      });
      assert.equal(ubah.status, 200);
      const cal = await minta(adm, 'GET', `/api/calendar?from=${hari}&to=${hari}`);
      assert.equal(cal.j.kegiatan.length, 1);
      assert.equal(cal.j.kegiatan[0].mulai, 600);
      assert.equal(cal.j.kegiatan[0].status, 'done');
      assert.equal((await minta(staf, 'DELETE', `/api/calendar/events/${e1.j.id}`)).status, 204);
      assert.equal((await minta(adm, 'GET', `/api/calendar?from=${hari}&to=${hari}`)).j.kegiatan.length, 0);
    });

    test('proyek & papan: metode bawaan tim, kunci item berurutan, pindah status, done → progres 100, status asing 422', async () => {
      const p = await minta(staf, 'POST', '/api/projects', {
        code: 'net',
        name: 'Jaringan lantai 2',
        timId: id['tim'],
        target: hari,
      });
      assert.equal(p.status, 201, JSON.stringify(p.j));
      const pr = (await minta(staf, 'GET', '/api/projects')).j[0];
      assert.deepEqual([pr.code, pr.metode, pr.status], ['NET', 'scrum', 'active']);
      const i1 = await minta(staf, 'POST', `/api/projects/${p.j.id}/items`, {
        judul: 'Pasang switch',
        pjId: id['kadek'],
        poin: 3,
      });
      const i2 = await minta(staf, 'POST', `/api/projects/${p.j.id}/items`, {
        judul: 'Label kabel',
        poin: 4,
      });
      assert.equal(i2.status, 422, 'poin harus Fibonacci');
      const i3 = await minta(staf, 'POST', `/api/projects/${p.j.id}/items`, {
        judul: 'Label kabel',
        target: '2020-01-01',
      });
      assert.deepEqual([i1.j.kunci, i3.j.kunci], ['NET-1', 'NET-2']);
      const papan = await minta(staf, 'GET', `/api/projects/${p.j.id}/board`);
      assert.deepEqual(
        papan.j.item.map((x: { status: string }) => x.status),
        ['backlog', 'backlog'],
      );
      assert.equal(
        (await minta(staf, 'PATCH', `/api/items/${i1.j.id}`, { status: 'tidak-ada' })).status,
        422,
      );
      assert.equal((await minta(staf, 'PATCH', `/api/items/${i1.j.id}`, { status: 'done' })).status, 200);
      const h = await d.admin.query(
        `SELECT progress, status_code FROM ds_monitoring.work_items WHERE id = $1`,
        [i1.j.id],
      );
      assert.deepEqual(h.rows[0], { progress: 100, status_code: 'done' });
      const riwayat = await d.admin.query(
        `SELECT from_code, to_code FROM ds_monitoring.work_item_status_history WHERE item_id = $1`,
        [i1.j.id],
      );
      assert.deepEqual(riwayat.rows, [{ from_code: 'backlog', to_code: 'done' }]);
      const dash = await minta(adm, 'GET', '/api/dashboard');
      assert.equal(dash.j.proyek_aktif, 1);
      assert.equal(dash.j.item_lewat, 1);
      assert.equal(dash.j.lewat[0].kunci, 'NET-2');
      assert.equal((await minta(staf, 'DELETE', `/api/items/${i3.j.id}`)).status, 204);
      assert.equal((await minta(staf, 'GET', `/api/projects/${p.j.id}/board`)).j.item.length, 1);
    });

    test('admin: "Tautkan akun saya" menautkan akun yang sedang dipakai; staf ditolak', async () => {
      await d.admin.query(
        `INSERT INTO auth.users(email, display_name, password_hash, is_framework_admin) VALUES ('admin2@vora.local','Administrator',$1,true)`,
        [await buatHash(SANDI_ADMIN)],
      );
      const a2 = await masuk('admin2@vora.local', SANDI_ADMIN);
      assert.equal((await minta(a2, 'GET', '/api/ref')).j.saya.employeeId, null);
      const t = await minta(a2, 'POST', '/api/admin/link-self', {
        nama: 'Druid Elderance',
        timIds: [id['tim']],
      });
      assert.equal(t.status, 201, JSON.stringify(t.j));
      const ref = await minta(a2, 'GET', '/api/ref');
      assert.equal(ref.j.saya.employeeId, t.j.id);
      assert.equal((await minta(a2, 'GET', '/api/auth/me')).j.user.nama, 'Druid Elderance');
      assert.deepEqual(ref.j.karyawan.find((k: { id: string }) => k.id === t.j.id).tim, [id['tim']]);
      assert.equal((await minta(staf, 'POST', '/api/admin/link-self', { nama: 'x' })).status, 403);
    });

    test('admin: reset sandi memutus sesi staf; nonaktifkan memblokir login; admin tidak bisa mencabut dirinya', async () => {
      assert.equal(
        (
          await minta(adm, 'POST', `/api/admin/employees/${id['kadek']}/reset-password`, {
            sandiBaru: 'Sandi-Reset-Uji-2026',
          })
        ).status,
        200,
      );
      assert.equal((await minta(staf, 'GET', '/api/ref')).status, 401);
      staf = await masuk('kadek@vora.local', 'Sandi-Reset-Uji-2026');
      assert.equal(
        (await minta(adm, 'PATCH', `/api/admin/employees/${id['adminEmp']}`, { admin: false })).status,
        422,
      );
      assert.equal(
        (await minta(adm, 'PATCH', `/api/admin/employees/${id['kadek']}`, { aktif: false })).status,
        200,
      );
      assert.equal((await minta(staf, 'GET', '/api/ref')).status, 401);
      assert.equal(
        (
          await minta(null, 'POST', '/api/auth/login', {
            email: 'kadek@vora.local',
            sandi: 'Sandi-Reset-Uji-2026',
          })
        ).status,
        401,
      );
    });
  },
);
