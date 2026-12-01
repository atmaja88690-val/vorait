import { useEffect, useState } from 'react';
import { api, fmtTanggal, pesanGalat, type Ref } from '../api';
import { Pesan } from '../ui';

interface Dasbor {
  hariIni: string;
  proyek_aktif: number;
  item_terbuka: number;
  item_lewat: number;
  lewat: { id: string; kunci: string; judul: string; pj: string | null; target: string; hari: number }[];
  hambatan: { karyawan: string; nama: string; tanggal: string; hambatan: string; umur: number }[];
  belumIsi: { id: string; nama: string }[];
  statusSaya: string | null;
}

const STATUS_HARI: Record<string, string> = {
  filled: 'Standup hari ini sudah diisi',
  missing: 'Standup hari ini belum diisi',
  non_workday: 'Hari ini bukan hari kerja',
  holiday: 'Hari ini libur',
  excluded: 'Hari ini cuti/dinas sepanjang hari',
  future: '',
};

export function Beranda(p: { ref_: Ref; buka: (h: 'standup' | 'proyek' | 'kalender') => void }) {
  const [d, setD] = useState<Dasbor | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  useEffect(() => {
    api<Dasbor>('GET', '/api/dashboard')
      .then(setD)
      .catch((e: unknown) => setGalat(pesanGalat(e)));
  }, []);
  if (galat) return <Pesan teks={galat} />;
  if (!d) return <p className="text-slate-500">Memuat…</p>;
  const kartu = (judul: string, nilai: number, warna: string, ke?: () => void) => (
    <button
      type="button"
      onClick={ke}
      className={`rounded-lg border bg-white p-4 text-left shadow-sm ${warna}`}
    >
      <div className="text-sm text-slate-600">{judul}</div>
      <div className="text-3xl font-bold">{nilai}</div>
    </button>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-xl font-bold">Beranda</h1>
        <span className="text-slate-600">{fmtTanggal(d.hariIni)} (WITA)</span>
        {d.statusSaya && STATUS_HARI[d.statusSaya] && (
          <button
            type="button"
            onClick={() => p.buka('standup')}
            className={`rounded px-2 py-0.5 text-sm ${d.statusSaya === 'missing' ? 'bg-amber-200 text-amber-900' : 'bg-lime-100 text-lime-900'}`}
          >
            {STATUS_HARI[d.statusSaya]}
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kartu('Proyek aktif', d.proyek_aktif, 'border-blue-200', () => p.buka('proyek'))}
        {kartu('Item terbuka', d.item_terbuka, 'border-cyan-200', () => p.buka('proyek'))}
        {kartu('Item lewat target', d.item_lewat, d.item_lewat ? 'border-red-300' : 'border-slate-200')}
        {kartu(
          'Hambatan terbuka',
          d.hambatan.length,
          d.hambatan.length ? 'border-amber-300' : 'border-slate-200',
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-lg bg-white p-4 shadow-sm">
          <h2 className="mb-2 font-semibold">Hambatan terbuka</h2>
          {d.hambatan.length === 0 && <p className="text-sm text-slate-500">Tidak ada.</p>}
          <ul className="space-y-2">
            {d.hambatan.map((h) => (
              <li key={h.karyawan} className="text-sm">
                <span className="font-medium">{h.nama}</span>{' '}
                <span className="text-slate-500">
                  ({fmtTanggal(h.tanggal)}, {h.umur} hari)
                </span>
                <p className="whitespace-pre-wrap text-slate-700">{h.hambatan}</p>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-lg bg-white p-4 shadow-sm">
          <h2 className="mb-2 font-semibold">Item lewat target</h2>
          {d.lewat.length === 0 && <p className="text-sm text-slate-500">Tidak ada.</p>}
          <ul className="space-y-1 text-sm">
            {d.lewat.map((i) => (
              <li key={i.id}>
                <span className="font-mono text-xs text-slate-500">{i.kunci}</span> {i.judul}{' '}
                <span className="text-maroon-700">
                  ({i.hari} hari{i.pj ? `, ${i.pj}` : ''})
                </span>
              </li>
            ))}
          </ul>
        </section>
        {p.ref_.saya.peran === 'admin' && (
          <section className="rounded-lg bg-white p-4 shadow-sm">
            <h2 className="mb-2 font-semibold">Belum mengisi standup hari ini</h2>
            {d.belumIsi.length === 0 && (
              <p className="text-sm text-slate-500">Semua sudah / bukan hari kerja.</p>
            )}
            <ul className="list-disc pl-5 text-sm">
              {d.belumIsi.map((k) => (
                <li key={k.id}>{k.nama}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
