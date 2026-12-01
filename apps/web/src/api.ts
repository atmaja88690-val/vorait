/** Klien API: cookie sesi dikirim otomatis (asal sama); token CSRF disimpan di memori, bukan localStorage. */
let csrf = '';
export const pasangCsrf = (t: string) => {
  csrf = t;
};

export class GalatApi extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

let saat401: () => void = () => undefined;
export const saatSesiHabis = (fn: () => void) => {
  saat401 = fn;
};

export async function api<T = unknown>(metode: string, path: string, badan?: unknown): Promise<T> {
  const h: Record<string, string> = {};
  if (badan !== undefined) h['content-type'] = 'application/json';
  if (metode !== 'GET') h['x-csrf-token'] = csrf;
  const r = await fetch(path, {
    method: metode,
    headers: h,
    body: badan === undefined ? null : JSON.stringify(badan),
    credentials: 'same-origin',
  });
  if (r.status === 204) return undefined as T;
  const j = (await r.json().catch(() => ({}))) as {
    error?: { code: string; message: string; fields?: Record<string, string> };
  };
  if (!r.ok) {
    const e = j.error ?? { code: 'INTERNAL', message: `Galat ${r.status}` };
    if (r.status === 401 && !path.startsWith('/api/auth/login')) saat401();
    throw new GalatApi(r.status, e.code, e.message, e.fields);
  }
  return j as T;
}

export const pesanGalat = (e: unknown) => {
  if (e instanceof GalatApi) {
    const f = e.fields ? Object.entries(e.fields).map(([k, v]) => `${k}: ${v}`) : [];
    return f.length && e.code === 'VALIDATION_FAILED' && e.message === 'Isian tidak valid'
      ? `Isian tidak valid — ${f.join('; ')}`
      : e.message;
  }
  return e instanceof Error ? e.message : String(e);
};

// ───────── tipe data ─────────
export interface Pengguna {
  id: string;
  email: string;
  nama: string;
  peran: 'admin' | 'staff';
  adminFramework: boolean;
  employeeId: string | null;
  noticeAckAt: string | null;
  perluPersetujuan: boolean;
}
export interface Kategori {
  id: string;
  code: string;
  name: string;
  kind: string;
  warna: string | null;
}
export interface Tim {
  id: string;
  code: string;
  name: string;
  metode: 'scrum' | 'kanban';
}
export interface KaryawanRef {
  id: string;
  nama: string;
  tim: string[];
}
export interface StatusAlur {
  metode: string;
  code: string;
  name: string;
  kategori: string;
  sort: number;
  warna: string | null;
  wip: number | null;
}
export interface ProyekRef {
  id: string;
  code: string;
  name: string;
  metode: string;
  tim: string;
  status: string;
}
export interface Ref {
  hariIni: string;
  kategori: Kategori[];
  tim: Tim[];
  karyawan: KaryawanRef[];
  status: StatusAlur[];
  jenisItem: { id: string; tim: string; code: string; name: string }[];
  proyek: ProyekRef[];
  saya: { employeeId: string | null; peran: 'admin' | 'staff'; nama: string };
}

// ───────── util tanggal (string YYYY-MM-DD, tanpa zona — hari ini datang dari server, WITA) ─────────
export const tambahHari = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
export const hariIso = (d: string) => {
  const w = new Date(`${d}T00:00:00Z`).getUTCDay();
  return w === 0 ? 7 : w;
};
export const awalMinggu = (d: string) => tambahHari(d, 1 - hariIso(d));
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
export const fmtTanggal = (d: string | null | undefined) => {
  if (!d) return '—';
  const [y, m, h] = d.split('-');
  return `${Number(h)} ${BULAN[Number(m) - 1] ?? ''} ${y}`;
};
export const namaHari = (d: string) => HARI[hariIso(d) - 1] ?? '';
export const fmtJam = (menit: number | null) =>
  menit === null
    ? ''
    : `${String(Math.floor(menit / 60)).padStart(2, '0')}:${String(menit % 60).padStart(2, '0')}`;
