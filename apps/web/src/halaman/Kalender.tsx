import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, awalMinggu, fmtJam, fmtTanggal, namaHari, pesanGalat, tambahHari, type Ref } from '../api';
import { Dialog, Isian, kelasInput, kelasInputPendek, kelasWarna, Pesan, Tombol, useSegar } from '../ui';

interface Kegiatan {
  id: string;
  karyawan: string;
  nama: string;
  kategori: string;
  tanggal: string;
  sepanjang_hari: boolean;
  mulai: number | null;
  durasi: number | null;
  judul: string;
  proyek: string | null;
  status: 'plan' | 'done' | 'cancelled';
}

interface Form {
  id?: string;
  karyawanId: string;
  kategoriId: string;
  tanggal: string;
  sepanjangHari: boolean;
  mulai: string;
  durasi: number;
  judul: string;
  proyekId: string;
  status: 'plan' | 'done' | 'cancelled';
}

const JAM = Array.from({ length: 96 }, (_, i) => fmtJam(i * 15));
const DURASI = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480];
const STATUS = { plan: 'Rencana', done: 'Terlaksana', cancelled: 'Batal' } as const;

export function Kalender(p: { ref_: Ref }) {
  const r = p.ref_;
  const [awal, setAwal] = useState(awalMinggu(r.hariIni));
  const [tim, setTim] = useState('');
  const [data, setData] = useState<{
    kegiatan: Kegiatan[];
    libur: { tanggal: string; nama: string }[];
  } | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [galatForm, setGalatForm] = useState<string | null>(null);
  const hari = useMemo(() => Array.from({ length: 7 }, (_, i) => tambahHari(awal, i)), [awal]);
  const kat = useMemo(() => new Map(r.kategori.map((k) => [k.id, k])), [r.kategori]);
  const bolehUbah = (karyawan: string) => r.saya.peran === 'admin' || r.saya.employeeId === karyawan;

  const muat = useCallback(async () => {
    try {
      setData(await api('GET', `/api/calendar?from=${awal}&to=${tambahHari(awal, 6)}`));
    } catch (e) {
      setGalat(pesanGalat(e));
    }
  }, [awal]);
  const segar = useSegar();
  useEffect(() => {
    if (segar >= 0) void muat();
  }, [muat, segar]);

  const orang = r.karyawan.filter((k) => !tim || k.tim.includes(tim));
  // pengguna sendiri di baris teratas
  orang.sort((a, b) => Number(b.id === r.saya.employeeId) - Number(a.id === r.saya.employeeId));

  const baru = (karyawan: string, tanggal: string) => {
    if (!bolehUbah(karyawan)) return;
    setGalatForm(null);
    setForm({
      karyawanId: karyawan,
      kategoriId: r.kategori[0]?.id ?? '',
      tanggal,
      sepanjangHari: false,
      mulai: '09:00',
      durasi: 60,
      judul: '',
      proyekId: '',
      status: tanggal < r.hariIni ? 'done' : 'plan',
    });
  };
  const ubah = (k: Kegiatan) => {
    setGalatForm(null);
    setForm({
      id: k.id,
      karyawanId: k.karyawan,
      kategoriId: k.kategori,
      tanggal: k.tanggal,
      sepanjangHari: k.sepanjang_hari,
      mulai: fmtJam(k.mulai ?? 540),
      durasi: k.durasi ?? 60,
      judul: k.judul,
      proyekId: k.proyek ?? '',
      status: k.status,
    });
  };

  const simpan = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const [h, m] = form.mulai.split(':').map(Number);
    const badan = {
      kategoriId: form.kategoriId,
      tanggal: form.tanggal,
      sepanjangHari: form.sepanjangHari,
      mulaiMenit: form.sepanjangHari ? null : (h ?? 0) * 60 + (m ?? 0),
      durasiMenit: form.sepanjangHari ? null : form.durasi,
      judul: form.judul,
      proyekId: form.proyekId || null,
      status: form.status,
    };
    try {
      if (form.id) await api('PATCH', `/api/calendar/events/${form.id}`, badan);
      else await api('POST', '/api/calendar/events', { ...badan, karyawanId: form.karyawanId });
      setForm(null);
      await muat();
    } catch (x) {
      setGalatForm(pesanGalat(x));
    }
  };
  const hapus = async () => {
    if (!form?.id || !confirm('Hapus kegiatan ini?')) return;
    try {
      await api('DELETE', `/api/calendar/events/${form.id}`);
      setForm(null);
      await muat();
    } catch (x) {
      setGalatForm(pesanGalat(x));
    }
  };
  const kindForm = form ? kat.get(form.kategoriId)?.kind : undefined;
  const hanyaLihat = form ? !bolehUbah(form.karyawanId) : false;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 judul-halaman">Kalender kegiatan</h1>
        <Tombol onClick={() => setAwal(tambahHari(awal, -7))}>‹</Tombol>
        <Tombol onClick={() => setAwal(awalMinggu(r.hariIni))}>Minggu ini</Tombol>
        <Tombol onClick={() => setAwal(tambahHari(awal, 7))}>›</Tombol>
        <span className="text-redup">
          {fmtTanggal(hari[0])} – {fmtTanggal(hari[6])}
        </span>
        <select
          className={`${kelasInputPendek} ml-auto`}
          value={tim}
          onChange={(e) => setTim(e.target.value)}
        >
          <option value="">Semua tim</option>
          {r.tim.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        {r.saya.employeeId && (
          <Tombol jenis="utama" onClick={() => baru(r.saya.employeeId ?? '', r.hariIni)}>
            + Kegiatan
          </Tombol>
        )}
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {r.kategori.map((k) => (
          <span key={k.id} className={`border px-1.5 ${kelasWarna(k.warna)}`}>
            {k.name}
          </span>
        ))}
      </div>
      <Pesan teks={galat} />
      <div className="panel overflow-x-auto p-0">
        <table className="w-full min-w-[900px] table-fixed border-collapse text-sm">
          <thead>
            <tr>
              <th className="w-40 border-b border-r p-2 text-left">Karyawan</th>
              {hari.map((d) => {
                const libur = data?.libur.find((l) => l.tanggal === d);
                return (
                  <th
                    key={d}
                    className={`border-b border-r p-2 text-left font-medium ${d === r.hariIni ? 'bg-sorot' : ''} ${libur || namaHari(d) === 'Min' ? 'text-red-700 dark:text-red-400' : ''}`}
                    title={libur?.nama}
                  >
                    {namaHari(d)} {Number(d.slice(8))}
                    {libur && <span className="block truncate text-xs font-normal">{libur.nama}</span>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {orang.length === 0 && (
              <tr>
                <td colSpan={8} className="p-4 text-redup">
                  Belum ada karyawan. Administrator menambahkannya di menu Karyawan &amp; Tim.
                </td>
              </tr>
            )}
            {orang.map((o) => (
              <tr key={o.id} className="align-top">
                <td className="border-b border-r p-2 font-medium">{o.nama}</td>
                {hari.map((d) => (
                  <td
                    key={d}
                    className={`h-20 border-b border-r p-1 ${d === r.hariIni ? 'bg-sorot/60' : ''} ${bolehUbah(o.id) ? 'cursor-pointer hover:bg-panel2' : ''}`}
                    onClick={() => baru(o.id, d)}
                  >
                    {data?.kegiatan
                      .filter((k) => k.karyawan === o.id && k.tanggal === d)
                      .map((k) => (
                        <button
                          type="button"
                          key={k.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            ubah(k);
                          }}
                          className={`mb-1 block w-full truncate border px-1 text-left text-xs ${kelasWarna(kat.get(k.kategori)?.warna)} ${k.status === 'cancelled' ? 'line-through opacity-60' : ''} ${k.status === 'plan' && d <= r.hariIni ? 'ring-1 ring-amber-500' : ''}`}
                          title={`${k.judul} — ${STATUS[k.status]}`}
                        >
                          {k.sepanjang_hari ? '' : `${fmtJam(k.mulai)} `}
                          {k.judul}
                        </button>
                      ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-redup">
        Klik sel kosong untuk menambah kegiatan (baris sendiri; Administrator semua baris). Bingkai jingga =
        rencana yang tanggalnya sudah tiba (perlu dikonfirmasi Terlaksana/Batal).
      </p>

      <Dialog
        judul={form?.id ? 'Kegiatan' : 'Kegiatan baru'}
        buka={form !== null}
        tutup={() => setForm(null)}
      >
        {form && (
          <form onSubmit={simpan}>
            <Pesan teks={galatForm} />
            <p className="mb-3 text-sm text-redup">
              {r.karyawan.find((k) => k.id === form.karyawanId)?.nama}
            </p>
            <fieldset disabled={hanyaLihat}>
              <Isian label="Judul">
                <input
                  className={kelasInput}
                  required
                  maxLength={200}
                  value={form.judul}
                  onChange={(e) => setForm({ ...form, judul: e.target.value })}
                />
              </Isian>
              <div className="grid grid-cols-2 gap-3">
                <Isian label="Kategori">
                  <select
                    className={kelasInput}
                    value={form.kategoriId}
                    onChange={(e) => {
                      const k = kat.get(e.target.value)?.kind;
                      setForm({
                        ...form,
                        kategoriId: e.target.value,
                        sepanjangHari: k === 'leave' ? true : k === 'incident' ? false : form.sepanjangHari,
                      });
                    }}
                  >
                    {r.kategori.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                </Isian>
                <Isian label="Tanggal">
                  <input
                    type="date"
                    className={kelasInput}
                    required
                    value={form.tanggal}
                    onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                  />
                </Isian>
              </div>
              <label className="mb-3 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.sepanjangHari}
                  disabled={kindForm === 'leave' || kindForm === 'incident'}
                  onChange={(e) => setForm({ ...form, sepanjangHari: e.target.checked })}
                />
                Sepanjang hari
              </label>
              {!form.sepanjangHari && (
                <div className="grid grid-cols-2 gap-3">
                  <Isian label="Mulai (WITA)">
                    <select
                      className={kelasInput}
                      value={form.mulai}
                      onChange={(e) => setForm({ ...form, mulai: e.target.value })}
                    >
                      {JAM.map((j) => (
                        <option key={j}>{j}</option>
                      ))}
                    </select>
                  </Isian>
                  <Isian label="Durasi">
                    <select
                      className={kelasInput}
                      value={form.durasi}
                      onChange={(e) => setForm({ ...form, durasi: Number(e.target.value) })}
                    >
                      {DURASI.map((m) => (
                        <option key={m} value={m}>
                          {m < 60 ? `${m} menit` : `${m / 60} jam`}
                        </option>
                      ))}
                    </select>
                  </Isian>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Isian label="Proyek (opsional)">
                  <select
                    className={kelasInput}
                    value={form.proyekId}
                    onChange={(e) => setForm({ ...form, proyekId: e.target.value })}
                  >
                    <option value="">—</option>
                    {r.proyek.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.code} · {pr.name}
                      </option>
                    ))}
                  </select>
                </Isian>
                <Isian label="Status">
                  <select
                    className={kelasInput}
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as Form['status'] })}
                  >
                    {Object.entries(STATUS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </Isian>
              </div>
            </fieldset>
            {!hanyaLihat && (
              <div className="flex gap-2">
                <Tombol type="submit" jenis="utama">
                  Simpan
                </Tombol>
                {form.id && (
                  <Tombol jenis="bahaya" onClick={() => void hapus()}>
                    Hapus
                  </Tombol>
                )}
              </div>
            )}
          </form>
        )}
      </Dialog>
    </div>
  );
}
