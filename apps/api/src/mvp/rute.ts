/**
 * MVP (keputusan pengguna 1 Des 2026): standup, kalender, proyek + papan SCRUM/Kanban, data karyawan & tim.
 * Endpoint domain ditulis langsung dengan SQL berparameter (pg). GridBuilder/FormBuilder (T-011 dst.)
 * menggantikan layar CRUD ini kemudian; aturan DB (trigger, RLS, audit) tetap berlaku penuh.
 * Penyederhanaan MVP yang disadari: transisi status bebas dalam satu metode; sprint belum dikelola;
 * semua pengguna masuk boleh mengubah item (D-A9a mengizinkan semua membuat proyek).
 */
import express, { type Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { buatHash, cekKebijakanSandi } from '../auth/sandi.js';
import { denganTx, type Db, type KonteksDb } from '../db.js';
import { adminWajib, bungkus, sesiWajib, urai } from '../http/bantu.js';
import { GalatApi } from '../http/errors.js';
import { wajibMasuk } from '../http/session.js';

const Uuid = z.string().uuid();
const Tanggal = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD');
const TeksOps = (maks: number) => z.string().trim().max(maks);
const NullUuid = Uuid.nullable().optional();
const NullTanggal = Tanggal.nullable().optional();

const tidakAda = (apa: string) => new GalatApi('NOT_FOUND', `${apa} tidak ditemukan`);

async function satu<T extends pg.QueryResultRow>(
  c: pg.PoolClient,
  sql: string,
  p: unknown[],
): Promise<T | undefined> {
  return (await c.query<T>(sql, p)).rows[0];
}

/** UPDATE dinamis dari peta kolom → nilai (hanya kunci yang dikirim). Nama kolom dari daftar tetap, bukan masukan. */
function set(peta: Record<string, unknown>, mulai = 2): { sql: string; nilai: unknown[] } {
  const k = Object.keys(peta).filter((x) => peta[x] !== undefined);
  return { sql: k.map((x, i) => `${x} = $${i + mulai}`).join(', '), nilai: k.map((x) => peta[x]) };
}

export function ruteMvp(db: Db): Router {
  const r = express.Router();
  // semua rute MVP wajib sesi; rute /api lain yang tidak dikenal tetap 404
  r.use(
    [
      '/api/ref',
      '/api/dashboard',
      '/api/standup',
      '/api/calendar',
      '/api/projects',
      '/api/items',
      '/api/admin',
    ],
    wajibMasuk,
  );

  const tx = <T>(k: KonteksDb, fn: (c: pg.PoolClient) => Promise<T>) => denganTx(db, k, fn);

  // ───────────── referensi ─────────────
  r.get(
    '/api/ref',
    bungkus(async (_req, res) => {
      const s = sesiWajib(res);
      const hasil = await tx(s.ktx, async (c) => {
        const q = async (sql: string) => (await c.query(sql)).rows;
        return {
          hariIni: (await q(`SELECT ds_monitoring.fn_today()::text AS d`))[0]?.d as string,
          kategori: await q(
            `SELECT id, code, name, kind, color_token AS warna FROM ds_monitoring.calendar_categories
              WHERE deleted_at IS NULL AND is_active ORDER BY sort`,
          ),
          tim: await q(
            `SELECT id, code, name, default_method AS metode FROM ds_monitoring.teams
              WHERE deleted_at IS NULL AND is_active ORDER BY name`,
          ),
          karyawan: await q(
            `SELECT e.id, e.full_name AS nama,
                    coalesce((SELECT array_agg(m.team_id) FROM ds_monitoring.team_members m
                               WHERE m.employee_id = e.id AND m.deleted_at IS NULL), '{}') AS tim
               FROM ds_monitoring.employees e WHERE e.deleted_at IS NULL AND e.is_active ORDER BY e.full_name`,
          ),
          status: await q(
            `SELECT method AS metode, code, name, category AS kategori, sort, color_token AS warna, wip_limit AS wip
               FROM ds_monitoring.workflow_statuses WHERE deleted_at IS NULL ORDER BY method, sort`,
          ),
          jenisItem: await q(
            `SELECT id, team_id AS tim, code, name FROM ds_monitoring.item_types
              WHERE deleted_at IS NULL AND is_active ORDER BY name`,
          ),
          proyek: await q(
            `SELECT id, code, name, method AS metode, team_id AS tim, status FROM ds_monitoring.projects
              WHERE deleted_at IS NULL ORDER BY code`,
          ),
        };
      });
      res.json({ ...hasil, saya: { employeeId: s.ktx.employeeId, peran: s.ktx.role, nama: s.nama } });
    }),
  );

  // ───────────── beranda ─────────────
  r.get(
    '/api/dashboard',
    bungkus(async (_req, res) => {
      const s = sesiWajib(res);
      const d = await tx(s.ktx, async (c) => {
        const hari =
          (await c.query<{ d: string }>(`SELECT ds_monitoring.fn_today()::text AS d`)).rows[0]?.d ?? '';
        const angka = (
          await c.query<{ proyek_aktif: number; item_terbuka: number; item_lewat: number }>(
            `SELECT (SELECT count(*) FROM ds_monitoring.projects WHERE deleted_at IS NULL AND status = 'active')::int AS proyek_aktif,
                    (SELECT count(*) FROM ds_monitoring.v_board_items WHERE status_category NOT IN ('done','cancel'))::int AS item_terbuka,
                    (SELECT count(*) FROM ds_monitoring.v_overdue_items)::int AS item_lewat`,
          )
        ).rows[0];
        const lewat = (
          await c.query(
            `SELECT id, project_id AS proyek, item_key AS kunci, title AS judul, assignee_name AS pj, due_date::text AS target,
                    terlambat_hari AS hari FROM ds_monitoring.v_overdue_items ORDER BY terlambat_hari DESC LIMIT 15`,
          )
        ).rows;
        const hambatan = (
          await c.query(
            `SELECT employee_id AS karyawan, full_name AS nama, log_date::text AS tanggal, blockers AS hambatan, umur_hari AS umur
               FROM ds_monitoring.v_open_blockers ORDER BY log_date DESC`,
          )
        ).rows;
        const belum =
          s.ktx.role === 'admin'
            ? (
                await c.query(
                  `SELECT employee_id AS id, full_name AS nama FROM ds_monitoring.fn_missing_logs($1)`,
                  [hari],
                )
              ).rows
            : [];
        const status =
          s.ktx.employeeId !== null
            ? (
                await c.query<{ s: string }>(`SELECT ds_monitoring.fn_day_status($1, $2::date) AS s`, [
                  s.ktx.employeeId,
                  hari,
                ])
              ).rows[0]?.s
            : null;
        return { hariIni: hari, ...angka, lewat, hambatan, belumIsi: belum, statusSaya: status ?? null };
      });
      res.json(d);
    }),
  );

  // ───────────── standup (RLS: Staf hanya miliknya) ─────────────
  r.get(
    '/api/standup',
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const { date } = urai(z.object({ date: Tanggal }), req.query);
      const d = await tx(s.ktx, async (c) => {
        const log = (
          await c.query(
            `SELECT l.id, l.employee_id AS karyawan, e.full_name AS nama, l.log_date::text AS tanggal, l.yesterday AS kemarin,
                    l.today AS hari_ini, l.blockers AS hambatan, l.updated_at AS diubah, l.row_version AS versi
               FROM ds_monitoring.daily_logs l JOIN ds_monitoring.employees e ON e.id = l.employee_id
              WHERE l.log_date = $1 AND l.deleted_at IS NULL ORDER BY e.full_name`,
            [date],
          )
        ).rows;
        const belum =
          s.ktx.role === 'admin'
            ? (
                await c.query(
                  `SELECT employee_id AS id, full_name AS nama FROM ds_monitoring.fn_missing_logs($1)`,
                  [date],
                )
              ).rows
            : [];
        return { tanggal: date, standup: log, belumIsi: belum };
      });
      res.json(d);
    }),
  );

  r.put(
    '/api/standup',
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const b = urai(
        z.object({ date: Tanggal, kemarin: TeksOps(4000), hariIni: TeksOps(4000), hambatan: TeksOps(4000) }),
        req.body,
      );
      if (!s.ktx.employeeId)
        throw new GalatApi(
          'BUSINESS_RULE',
          'Akun Anda belum terhubung ke data karyawan — hubungi Administrator',
        );
      const hasil = await tx(s.ktx, async (c) => {
        const hari =
          (await satu<{ d: string }>(c, `SELECT ds_monitoring.fn_today()::text AS d`, []))?.d ?? '';
        if (b.date > hari)
          throw new GalatApi('BUSINESS_RULE', 'Standup tidak bisa diisi untuk tanggal yang akan datang');
        return satu(
          c,
          `INSERT INTO ds_monitoring.daily_logs (employee_id, log_date, yesterday, today, blockers)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (employee_id, log_date) DO UPDATE
             SET yesterday = EXCLUDED.yesterday, today = EXCLUDED.today, blockers = EXCLUDED.blockers, deleted_at = NULL
           RETURNING id, row_version AS versi`,
          [s.ktx.employeeId, b.date, b.kemarin, b.hariIni, b.hambatan],
        );
      });
      res.json(hasil);
    }),
  );

  // ───────────── kalender ─────────────
  const SkemaKegiatan = z.object({
    karyawanId: Uuid.optional(),
    kategoriId: Uuid,
    tanggal: Tanggal,
    sepanjangHari: z.boolean(),
    mulaiMenit: z.number().int().min(0).max(1425).multipleOf(15).nullable().optional(),
    durasiMenit: z.number().int().min(15).max(1440).multipleOf(15).nullable().optional(),
    judul: z.string().trim().min(1).max(200),
    proyekId: NullUuid,
    status: z.enum(['plan', 'done', 'cancelled']).optional(),
  });

  async function cekBentukKegiatan(
    c: pg.PoolClient,
    k: {
      kategoriId: string;
      sepanjangHari: boolean;
      mulaiMenit?: number | null | undefined;
      durasiMenit?: number | null | undefined;
    },
  ) {
    const kat = await satu<{ kind: string }>(
      c,
      `SELECT kind FROM ds_monitoring.calendar_categories WHERE id = $1 AND deleted_at IS NULL`,
      [k.kategoriId],
    );
    if (!kat) throw tidakAda('Kategori');
    if (kat.kind === 'leave' && !k.sepanjangHari)
      throw new GalatApi('VALIDATION_FAILED', 'Cuti harus sepanjang hari', {
        sepanjangHari: 'Cuti harus sepanjang hari',
      });
    if (kat.kind === 'incident' && k.sepanjangHari)
      throw new GalatApi('VALIDATION_FAILED', 'Insiden harus berjam', {
        sepanjangHari: 'Insiden harus berjam',
      });
    if (!k.sepanjangHari) {
      if (k.mulaiMenit == null || k.durasiMenit == null)
        throw new GalatApi('VALIDATION_FAILED', 'Jam mulai dan durasi wajib diisi', { mulaiMenit: 'Wajib' });
      if (k.mulaiMenit + k.durasiMenit > 1440)
        throw new GalatApi('VALIDATION_FAILED', 'Kegiatan melewati 24:00 — pecah per hari', {
          durasiMenit: 'Lewat 24:00',
        });
    }
  }

  const KOLOM_KEGIATAN = `ev.id, ev.employee_id AS karyawan, e.full_name AS nama, ev.category_id AS kategori,
    ev.event_date::text AS tanggal, ev.all_day AS sepanjang_hari, ev.start_min AS mulai, ev.duration_min AS durasi,
    ev.title AS judul, ev.project_id AS proyek, ev.status, ev.row_version AS versi`;

  r.get(
    '/api/calendar',
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const { from, to } = urai(z.object({ from: Tanggal, to: Tanggal }), req.query);
      if (to < from) throw new GalatApi('VALIDATION_FAILED', 'Rentang tanggal terbalik');
      const rows = await tx(s.ktx, async (c) => {
        await c.query(`SELECT ds_monitoring.fn_cek_rentang($1, $2)`, [from, to]);
        const ev = (
          await c.query(
            `SELECT ${KOLOM_KEGIATAN} FROM ds_monitoring.calendar_events ev JOIN ds_monitoring.employees e ON e.id = ev.employee_id
              WHERE ev.deleted_at IS NULL AND ev.event_date BETWEEN $1 AND $2
              ORDER BY ev.event_date, ev.all_day DESC, ev.start_min NULLS FIRST`,
            [from, to],
          )
        ).rows;
        const libur = (
          await c.query(
            `SELECT holiday_date::text AS tanggal, name AS nama FROM ds_monitoring.holidays
              WHERE deleted_at IS NULL AND holiday_date BETWEEN $1 AND $2`,
            [from, to],
          )
        ).rows;
        return { kegiatan: ev, libur };
      });
      res.json(rows);
    }),
  );

  function pemilikAtauAdmin(ktx: KonteksDb, karyawan: string) {
    if (ktx.role !== 'admin' && ktx.employeeId !== karyawan)
      throw new GalatApi('FORBIDDEN', 'Hanya pemilik kegiatan atau Administrator yang boleh mengubah');
  }

  r.post(
    '/api/calendar/events',
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const b = urai(SkemaKegiatan, req.body);
      const karyawan = b.karyawanId ?? s.ktx.employeeId;
      if (!karyawan) throw new GalatApi('BUSINESS_RULE', 'Akun Anda belum terhubung ke data karyawan');
      pemilikAtauAdmin(s.ktx, karyawan);
      const ev = await tx(s.ktx, async (c) => {
        await cekBentukKegiatan(c, b);
        return satu(
          c,
          `INSERT INTO ds_monitoring.calendar_events
             (employee_id, category_id, event_date, all_day, start_min, duration_min, title, project_id, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id, row_version AS versi`,
          [
            karyawan,
            b.kategoriId,
            b.tanggal,
            b.sepanjangHari,
            b.sepanjangHari ? null : b.mulaiMenit,
            b.sepanjangHari ? null : b.durasiMenit,
            b.judul,
            b.proyekId ?? null,
            b.status ?? 'plan',
          ],
        );
      });
      res.status(201).json(ev);
    }),
  );

  r.patch(
    '/api/calendar/events/:id',
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const id = urai(Uuid, req.params['id']);
      const b = urai(SkemaKegiatan.omit({ karyawanId: true }), req.body);
      const ev = await tx(s.ktx, async (c) => {
        const lama = await satu<{ employee_id: string }>(
          c,
          `SELECT employee_id FROM ds_monitoring.calendar_events WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
          [id],
        );
        if (!lama) throw tidakAda('Kegiatan');
        pemilikAtauAdmin(s.ktx, lama.employee_id);
        await cekBentukKegiatan(c, b);
        return satu(
          c,
          `UPDATE ds_monitoring.calendar_events SET category_id = $2, event_date = $3, all_day = $4, start_min = $5,
                  duration_min = $6, title = $7, project_id = $8, status = $9,
                  confirmed_at = CASE WHEN $9 <> 'plan' THEN coalesce(confirmed_at, now()) END
            WHERE id = $1 RETURNING id, row_version AS versi`,
          [
            id,
            b.kategoriId,
            b.tanggal,
            b.sepanjangHari,
            b.sepanjangHari ? null : b.mulaiMenit,
            b.sepanjangHari ? null : b.durasiMenit,
            b.judul,
            b.proyekId ?? null,
            b.status ?? 'plan',
          ],
        );
      });
      res.json(ev);
    }),
  );

  r.delete(
    '/api/calendar/events/:id',
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const id = urai(Uuid, req.params['id']);
      await tx(s.ktx, async (c) => {
        const lama = await satu<{ employee_id: string }>(
          c,
          `SELECT employee_id FROM ds_monitoring.calendar_events WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
          [id],
        );
        if (!lama) throw tidakAda('Kegiatan');
        pemilikAtauAdmin(s.ktx, lama.employee_id);
        await c.query(`UPDATE ds_monitoring.calendar_events SET deleted_at = now() WHERE id = $1`, [id]);
      });
      res.status(204).end();
    }),
  );

  // ───────────── proyek & papan ─────────────
  r.get(
    '/api/projects',
    bungkus(async (_req, res) => {
      const s = sesiWajib(res);
      const rows = await tx(
        s.ktx,
        async (c) =>
          (
            await c.query(
              `SELECT p.id, p.code, p.name, p.description AS deskripsi, p.team_id AS tim, t.name AS nama_tim, p.method AS metode,
                    p.pic_id AS pic, e.full_name AS nama_pic, p.start_date::text AS mulai, p.target_date::text AS target,
                    p.status, p.row_version AS versi,
                    (SELECT count(*) FROM ds_monitoring.v_board_items b WHERE b.project_id = p.id)::int AS jumlah_item,
                    (SELECT count(*) FROM ds_monitoring.v_board_items b WHERE b.project_id = p.id AND b.status_category = 'done')::int AS item_selesai,
                    (SELECT count(*) FROM ds_monitoring.v_board_items b WHERE b.project_id = p.id AND b.lewat_target)::int AS item_lewat
               FROM ds_monitoring.projects p JOIN ds_monitoring.teams t ON t.id = p.team_id
               LEFT JOIN ds_monitoring.employees e ON e.id = p.pic_id
              WHERE p.deleted_at IS NULL ORDER BY p.status = 'done', p.code`,
            )
          ).rows,
      );
      res.json(rows);
    }),
  );

  const SkemaProyek = z.object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z][A-Z0-9]{1,19}$/, 'Huruf besar/angka, 2–20, diawali huruf'),
    name: z.string().trim().min(1).max(150),
    deskripsi: TeksOps(4000).nullable().optional(),
    timId: Uuid,
    metode: z.enum(['scrum', 'kanban']).optional(),
    picId: NullUuid,
    mulai: NullTanggal,
    target: NullTanggal,
    status: z.enum(['plan', 'active', 'hold', 'done']).optional(),
  });

  r.post(
    '/api/projects',
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const b = urai(SkemaProyek, req.body);
      const p = await tx(s.ktx, async (c) => {
        const tim = await satu<{ default_method: string }>(
          c,
          `SELECT default_method FROM ds_monitoring.teams WHERE id = $1 AND deleted_at IS NULL`,
          [b.timId],
        );
        if (!tim) throw tidakAda('Tim');
        return satu(
          c,
          `INSERT INTO ds_monitoring.projects (code, name, description, team_id, method, pic_id, start_date, target_date, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
          [
            b.code,
            b.name,
            b.deskripsi ?? null,
            b.timId,
            b.metode ?? tim.default_method, // FR-12: bawaan metode tim
            b.picId ?? null,
            b.mulai ?? null,
            b.target ?? null,
            b.status ?? 'active',
          ],
        );
      });
      res.status(201).json(p);
    }),
  );

  r.patch(
    '/api/projects/:id',
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const id = urai(Uuid, req.params['id']);
      const b = urai(SkemaProyek.omit({ code: true, timId: true }).partial(), req.body);
      await tx(s.ktx, async (c) => {
        const u = set({
          name: b.name,
          description: b.deskripsi,
          method: b.metode,
          pic_id: b.picId,
          start_date: b.mulai,
          target_date: b.target,
          status: b.status,
        });
        if (!u.sql) return;
        const r2 = await c.query(
          `UPDATE ds_monitoring.projects SET ${u.sql} WHERE id = $1 AND deleted_at IS NULL`,
          [id, ...u.nilai],
        );
        if (!r2.rowCount) throw tidakAda('Proyek');
      });
      res.json({ ok: true });
    }),
  );

  r.get(
    '/api/projects/:id/board',
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const id = urai(Uuid, req.params['id']);
      const d = await tx(s.ktx, async (c) => {
        const p = await satu<{ method: string }>(
          c,
          `SELECT id, code, name, method, team_id AS tim, status FROM ds_monitoring.projects WHERE id = $1 AND deleted_at IS NULL`,
          [id],
        );
        if (!p) throw tidakAda('Proyek');
        const items = (
          await c.query(
            `SELECT id, item_key AS kunci, title AS judul, status_code AS status, status_category AS kategori, priority AS prioritas,
                    type_id AS jenis, type_code AS kode_jenis, assignee_id AS pj, assignee_name AS nama_pj, story_points AS poin,
                    progress AS progres, due_date::text AS target, lewat_target, row_version AS versi
               FROM ds_monitoring.v_board_items WHERE project_id = $1
              ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, item_key`,
            [id],
          )
        ).rows;
        return { proyek: p, item: items };
      });
      res.json(d);
    }),
  );

  const SkemaItem = z.object({
    judul: z.string().trim().min(1).max(200),
    deskripsi: TeksOps(8000).nullable().optional(),
    jenisId: Uuid.optional(),
    pjId: NullUuid,
    prioritas: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
    poin: z
      .number()
      .int()
      .refine((x) => [0, 1, 2, 3, 5, 8, 13].includes(x), 'Poin harus 0, 1, 2, 3, 5, 8, atau 13')
      .nullable()
      .optional(),
    target: NullTanggal,
    status: z.string().max(30).optional(),
    progres: z.number().int().min(0).max(100).optional(),
  });

  async function cekStatus(c: pg.PoolClient, metode: string, kode: string) {
    const st = await satu<{ category: string }>(
      c,
      `SELECT category FROM ds_monitoring.workflow_statuses WHERE method = $1 AND code = $2 AND deleted_at IS NULL`,
      [metode, kode],
    );
    if (!st)
      throw new GalatApi('BUSINESS_RULE', `Status ${kode} tidak ada di alur ${metode}`, {
        status: 'Status tidak sah',
      });
    return st.category;
  }

  r.post(
    '/api/projects/:id/items',
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const id = urai(Uuid, req.params['id']);
      const b = urai(SkemaItem, req.body);
      const it = await tx(s.ktx, async (c) => {
        // kunci baris proyek → item_key berurutan tanpa bentrok
        const p = await satu<{ code: string; method: string; team_id: string; next_item_no: number }>(
          c,
          `SELECT code, method, team_id, next_item_no FROM ds_monitoring.projects WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
          [id],
        );
        if (!p) throw tidakAda('Proyek');
        let jenis = b.jenisId;
        if (!jenis) {
          jenis = (
            await satu<{ id: string }>(
              c,
              `SELECT id FROM ds_monitoring.item_types WHERE team_id = $1 AND deleted_at IS NULL AND is_active
                ORDER BY code = 'TASK' DESC, code LIMIT 1`,
              [p.team_id],
            )
          )?.id;
          if (!jenis) throw new GalatApi('BUSINESS_RULE', 'Tim proyek belum punya jenis item');
        }
        const status = b.status ?? (p.method === 'scrum' ? 'backlog' : 'todo');
        await cekStatus(c, p.method, status);
        await c.query(`UPDATE ds_monitoring.projects SET next_item_no = next_item_no + 1 WHERE id = $1`, [
          id,
        ]);
        return satu(
          c,
          `INSERT INTO ds_monitoring.work_items (project_id, item_key, type_id, title, description, status_code, priority,
                                                 assignee_id, story_points, progress, due_date)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id, item_key AS kunci`,
          [
            id,
            `${p.code}-${p.next_item_no}`,
            jenis,
            b.judul,
            b.deskripsi ?? null,
            status,
            b.prioritas ?? 'medium',
            b.pjId ?? null,
            b.poin ?? null,
            b.progres ?? 0,
            b.target ?? null,
          ],
        );
      });
      res.status(201).json(it);
    }),
  );

  r.patch(
    '/api/items/:id',
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const id = urai(Uuid, req.params['id']);
      const b = urai(SkemaItem.partial(), req.body);
      await tx(s.ktx, async (c) => {
        const lama = await satu<{ method: string }>(
          c,
          `SELECT p.method FROM ds_monitoring.work_items w JOIN ds_monitoring.projects p ON p.id = w.project_id
            WHERE w.id = $1 AND w.deleted_at IS NULL FOR UPDATE OF w`,
          [id],
        );
        if (!lama) throw tidakAda('Item');
        let progres = b.progres;
        if (
          b.status !== undefined &&
          (await cekStatus(c, lama.method, b.status)) === 'done' &&
          progres === undefined
        )
          progres = 100;
        const u = set({
          title: b.judul,
          description: b.deskripsi,
          type_id: b.jenisId,
          assignee_id: b.pjId,
          priority: b.prioritas,
          story_points: b.poin,
          due_date: b.target,
          status_code: b.status,
          progress: progres,
        });
        if (u.sql)
          await c.query(`UPDATE ds_monitoring.work_items SET ${u.sql} WHERE id = $1`, [id, ...u.nilai]);
      });
      res.json({ ok: true });
    }),
  );

  r.delete(
    '/api/items/:id',
    bungkus(async (req, res) => {
      const s = sesiWajib(res);
      const id = urai(Uuid, req.params['id']);
      await tx(s.ktx, async (c) => {
        const r2 = await c.query(
          `UPDATE ds_monitoring.work_items SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL`,
          [id],
        );
        if (!r2.rowCount) throw tidakAda('Item');
      });
      res.status(204).end();
    }),
  );

  // ───────────── Administrator: tim & karyawan ─────────────
  r.get(
    '/api/admin/teams',
    bungkus(async (_req, res) => {
      const s = adminWajib(res);
      const rows = await tx(
        s.ktx,
        async (c) =>
          (
            await c.query(
              `SELECT t.id, t.code, t.name, t.default_method AS metode, t.is_active AS aktif, t.row_version AS versi,
                    (SELECT count(*) FROM ds_monitoring.team_members m WHERE m.team_id = t.id AND m.deleted_at IS NULL)::int AS anggota
               FROM ds_monitoring.teams t WHERE t.deleted_at IS NULL ORDER BY t.name`,
            )
          ).rows,
      );
      res.json(rows);
    }),
  );

  const SkemaTim = z.object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z][A-Z0-9_]{1,19}$/, 'Huruf besar/angka, 2–20'),
    name: z.string().trim().min(1).max(80),
    metode: z.enum(['scrum', 'kanban']),
    aktif: z.boolean().optional(),
  });

  r.post(
    '/api/admin/teams',
    bungkus(async (req, res) => {
      const s = adminWajib(res);
      const b = urai(SkemaTim, req.body);
      const t = await tx(s.ktx, async (c) => {
        const t2 = await satu<{ id: string }>(
          c,
          `INSERT INTO ds_monitoring.teams (code, name, default_method) VALUES ($1, $2, $3) RETURNING id`,
          [b.code, b.name, b.metode],
        );
        // jenis item bawaan per tim (FR-13) — bisa diubah nanti lewat data master
        await c.query(
          `INSERT INTO ds_monitoring.item_types (team_id, code, name)
           VALUES ($1, 'TASK', 'Tugas'), ($1, 'BUG', 'Bug'), ($1, 'STORY', 'Story'), ($1, 'SUPPORT', 'Dukungan')`,
          [t2?.id],
        );
        return t2;
      });
      res.status(201).json(t);
    }),
  );

  r.patch(
    '/api/admin/teams/:id',
    bungkus(async (req, res) => {
      const s = adminWajib(res);
      const id = urai(Uuid, req.params['id']);
      const b = urai(SkemaTim.omit({ code: true }).partial(), req.body);
      await tx(s.ktx, async (c) => {
        const u = set({ name: b.name, default_method: b.metode, is_active: b.aktif });
        if (!u.sql) return;
        const r2 = await c.query(
          `UPDATE ds_monitoring.teams SET ${u.sql} WHERE id = $1 AND deleted_at IS NULL`,
          [id, ...u.nilai],
        );
        if (!r2.rowCount) throw tidakAda('Tim');
      });
      res.json({ ok: true });
    }),
  );

  r.get(
    '/api/admin/employees',
    bungkus(async (_req, res) => {
      const s = adminWajib(res);
      const rows = await tx(
        s.ktx,
        async (c) =>
          (
            await c.query(
              `SELECT e.id, e.full_name AS nama, e.is_active AS aktif, e.user_id AS akun, u.email, u.is_framework_admin AS admin,
                    u.is_active AS akun_aktif, (u.locked_until > now()) AS terkunci, u.last_seen_at AS terakhir,
                    coalesce((SELECT array_agg(m.team_id) FROM ds_monitoring.team_members m
                               WHERE m.employee_id = e.id AND m.deleted_at IS NULL), '{}') AS tim
               FROM ds_monitoring.employees e LEFT JOIN auth.users u ON u.id = e.user_id
              WHERE e.deleted_at IS NULL ORDER BY e.is_active DESC, e.full_name`,
            )
          ).rows,
      );
      const tanpa = await db.query(
        `SELECT u.id, u.email, u.display_name AS nama FROM auth.users u
          WHERE u.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM ds_monitoring.employees e WHERE e.user_id = u.id)`,
      );
      res.json({ karyawan: rows, akunTanpaKaryawan: tanpa.rows });
    }),
  );

  const SkemaKaryawan = z.object({
    nama: z.string().trim().min(1).max(120),
    email: z.string().trim().toLowerCase().email().max(254).nullable().optional(),
    sandiAwal: z.string().max(256).nullable().optional(),
    admin: z.boolean().optional(),
    timIds: z.array(Uuid).max(20).optional(),
    aktif: z.boolean().optional(),
  });

  async function aturTim(c: pg.PoolClient, karyawan: string, timIds: string[]) {
    await c.query(
      `UPDATE ds_monitoring.team_members SET deleted_at = now()
        WHERE employee_id = $1 AND deleted_at IS NULL AND NOT (team_id = ANY($2::uuid[]))`,
      [karyawan, timIds],
    );
    for (const t of timIds)
      await c.query(
        `INSERT INTO ds_monitoring.team_members (team_id, employee_id) VALUES ($1, $2)
         ON CONFLICT (team_id, employee_id) DO UPDATE SET deleted_at = NULL WHERE ds_monitoring.team_members.deleted_at IS NOT NULL`,
        [t, karyawan],
      );
  }

  async function catatAuditAkun(c: pg.PoolClient, aktor: string, userId: string, op: 'I' | 'U', isi: object) {
    const baru = Object.fromEntries(Object.entries(isi).filter(([, v]) => v !== undefined));
    await c.query(
      `INSERT INTO audit.data_changes(actor_id, table_name, row_id, op, new_data, changed)
       VALUES ($1, 'auth.users', $2, $3, $4, $5)`,
      [aktor, userId, op, baru, Object.keys(baru)],
    );
  }

  r.post(
    '/api/admin/employees',
    bungkus(async (req, res) => {
      const s = adminWajib(res);
      const b = urai(SkemaKaryawan, req.body);
      let hashBaru: string | null = null;
      if (b.email && b.sandiAwal) {
        const p = cekKebijakanSandi(b.sandiAwal, b.email);
        if (p) throw new GalatApi('VALIDATION_FAILED', p, { sandiAwal: p });
        hashBaru = await buatHash(b.sandiAwal);
      }
      const hasil = await tx(s.ktx, async (c) => {
        let userId: string | null = null;
        if (b.email) {
          const ada = await satu<{ id: string; terpakai: boolean }>(
            c,
            `SELECT u.id, EXISTS (SELECT 1 FROM ds_monitoring.employees e WHERE e.user_id = u.id) AS terpakai
               FROM auth.users u WHERE u.email = $1`,
            [b.email],
          );
          if (ada?.terpakai)
            throw new GalatApi('CONFLICT', 'Email sudah dipakai karyawan lain', { email: 'Sudah dipakai' });
          if (ada)
            userId = ada.id; // tautkan akun yang sudah ada (mis. Administrator pertama)
          else {
            if (!hashBaru)
              throw new GalatApi('VALIDATION_FAILED', 'Sandi awal wajib untuk akun baru', {
                sandiAwal: 'Wajib',
              });
            userId =
              (
                await satu<{ id: string }>(
                  c,
                  `INSERT INTO auth.users (email, display_name, password_hash, is_framework_admin, created_by)
                   VALUES ($1, $2, $3, $4, $5) RETURNING id`,
                  [b.email, b.nama, hashBaru, b.admin ?? false, s.userId],
                )
              )?.id ?? null;
            if (userId)
              await catatAuditAkun(c, s.userId, userId, 'I', {
                email: b.email,
                is_framework_admin: b.admin ?? false,
              });
          }
        }
        const e = await satu<{ id: string }>(
          c,
          `INSERT INTO ds_monitoring.employees (full_name, user_id, contact_email, is_active) VALUES ($1, $2, $3, $4) RETURNING id`,
          [b.nama, userId, b.email ?? null, b.aktif ?? true],
        );
        if (e && b.timIds) await aturTim(c, e.id, b.timIds);
        return e;
      });
      res.status(201).json(hasil);
    }),
  );

  r.patch(
    '/api/admin/employees/:id',
    bungkus(async (req, res) => {
      const s = adminWajib(res);
      const id = urai(Uuid, req.params['id']);
      const b = urai(SkemaKaryawan.omit({ email: true, sandiAwal: true }).partial(), req.body);
      await tx(s.ktx, async (c) => {
        const e = await satu<{ user_id: string | null }>(
          c,
          `SELECT user_id FROM ds_monitoring.employees WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
          [id],
        );
        if (!e) throw tidakAda('Karyawan');
        const u = set({ full_name: b.nama, is_active: b.aktif });
        if (u.sql)
          await c.query(`UPDATE ds_monitoring.employees SET ${u.sql} WHERE id = $1`, [id, ...u.nilai]);
        if (b.timIds) await aturTim(c, id, b.timIds);
        if (e.user_id && (b.admin !== undefined || b.aktif !== undefined || b.nama !== undefined)) {
          if (e.user_id === s.userId && (b.admin === false || b.aktif === false))
            throw new GalatApi(
              'BUSINESS_RULE',
              'Tidak bisa mencabut hak admin atau menonaktifkan akun sendiri',
            );
          const ua = set({ is_framework_admin: b.admin, is_active: b.aktif, display_name: b.nama });
          await c.query(
            `UPDATE auth.users SET ${ua.sql}, updated_at = now(), updated_by = $${ua.nilai.length + 2},
                    row_version = row_version + 1 WHERE id = $1`,
            [e.user_id, ...ua.nilai, s.userId],
          );
          if (b.aktif === false) await c.query(`DELETE FROM auth.sessions WHERE user_id = $1`, [e.user_id]);
          await catatAuditAkun(c, s.userId, e.user_id, 'U', {
            is_framework_admin: b.admin,
            is_active: b.aktif,
          });
        }
      });
      res.json({ ok: true });
    }),
  );

  // Tautkan akun yang sedang dipakai (mis. Administrator pertama dari CLI) ke data karyawan baru — satu klik dari peringatan.
  r.post(
    '/api/admin/link-self',
    bungkus(async (req, res) => {
      const s = adminWajib(res);
      const b = urai(
        z.object({ nama: z.string().trim().min(1).max(120), timIds: z.array(Uuid).max(20).optional() }),
        req.body,
      );
      const e = await tx(s.ktx, async (c) => {
        const ada = await satu<{ id: string }>(
          c,
          `SELECT id FROM ds_monitoring.employees WHERE user_id = $1`,
          [s.userId],
        );
        if (ada) throw new GalatApi('CONFLICT', 'Akun Anda sudah terhubung ke data karyawan');
        const email = (
          await satu<{ email: string }>(c, `SELECT email FROM auth.users WHERE id = $1`, [s.userId])
        )?.email;
        const baru = await satu<{ id: string }>(
          c,
          `INSERT INTO ds_monitoring.employees (full_name, user_id, contact_email) VALUES ($1, $2, $3) RETURNING id`,
          [b.nama, s.userId, email ?? null],
        );
        if (baru && b.timIds) await aturTim(c, baru.id, b.timIds);
        return baru;
      });
      res.status(201).json(e);
    }),
  );

  r.post(
    '/api/admin/employees/:id/reset-password',
    bungkus(async (req, res) => {
      const s = adminWajib(res);
      const id = urai(Uuid, req.params['id']);
      const { sandiBaru } = urai(z.object({ sandiBaru: z.string().max(256) }), req.body);
      const akun = await tx(s.ktx, async (c) =>
        satu<{ user_id: string | null; email: string }>(
          c,
          `SELECT e.user_id, u.email FROM ds_monitoring.employees e JOIN auth.users u ON u.id = e.user_id
            WHERE e.id = $1 AND e.deleted_at IS NULL`,
          [id],
        ),
      );
      if (!akun?.user_id) throw tidakAda('Akun karyawan');
      const p = cekKebijakanSandi(sandiBaru, akun.email);
      if (p) throw new GalatApi('VALIDATION_FAILED', p, { sandiBaru: p });
      const h = await buatHash(sandiBaru);
      const uid = akun.user_id;
      await tx(s.ktx, async (c) => {
        await c.query(
          `UPDATE auth.users SET password_hash = $2, failed_count = 0, failed_since = NULL, locked_until = NULL,
                  updated_at = now(), updated_by = $3, row_version = row_version + 1 WHERE id = $1`,
          [uid, h, s.userId],
        );
        await c.query(`DELETE FROM auth.sessions WHERE user_id = $1`, [uid]);
        await catatAuditAkun(c, s.userId, uid, 'U', { password_hash: 'direset_admin', locked_until: null });
      });
      res.json({ ok: true });
    }),
  );

  return r;
}
