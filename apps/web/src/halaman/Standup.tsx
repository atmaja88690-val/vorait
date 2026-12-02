import { useCallback, useEffect, useState } from 'react';
import { api, fmtTanggal, namaHari, pesanGalat, tambahHari, type Ref } from '../api';
import { Isian, kelasInput, kelasInputPendek, Pesan, Tombol, useSegar } from '../ui';

interface Log {
  id: string;
  karyawan: string;
  nama: string;
  tanggal: string;
  kemarin: string;
  hari_ini: string;
  hambatan: string;
  diubah: string;
}

export function Standup(p: { ref_: Ref }) {
  const [tgl, setTgl] = useState(p.ref_.hariIni);
  const [data, setData] = useState<{ standup: Log[]; belumIsi: { id: string; nama: string }[] } | null>(null);
  const [form, setForm] = useState({ kemarin: '', hariIni: '', hambatan: '' });
  const [galat, setGalat] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const saya = p.ref_.saya.employeeId;

  const muat = useCallback(async () => {
    setGalat(null);
    try {
      const r = await api<{ standup: Log[]; belumIsi: { id: string; nama: string }[] }>(
        'GET',
        `/api/standup?date=${tgl}`,
      );
      setData(r);
      const m = r.standup.find((l) => l.karyawan === saya);
      setForm({ kemarin: m?.kemarin ?? '', hariIni: m?.hari_ini ?? '', hambatan: m?.hambatan ?? '' });
    } catch (e) {
      setGalat(pesanGalat(e));
    }
  }, [tgl, saya]);
  const segar = useSegar();
  useEffect(() => {
    if (segar >= 0) void muat();
  }, [muat, segar]);

  const simpan = async () => {
    setGalat(null);
    setOk(null);
    try {
      await api('PUT', '/api/standup', { date: tgl, ...form });
      setOk('Standup tersimpan.');
      await muat();
    } catch (e) {
      setGalat(pesanGalat(e));
    }
  };
  const lain = data?.standup.filter((l) => l.karyawan !== saya) ?? [];
  const masaDepan = tgl > p.ref_.hariIni;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 judul-halaman">Standup harian</h1>
        <Tombol onClick={() => setTgl(tambahHari(tgl, -1))}>‹</Tombol>
        <input
          type="date"
          className={kelasInputPendek}
          value={tgl}
          max={p.ref_.hariIni}
          onChange={(e) => e.target.value && setTgl(e.target.value)}
        />
        <Tombol onClick={() => setTgl(tambahHari(tgl, 1))} disabled={tgl >= p.ref_.hariIni}>
          ›
        </Tombol>
        <Tombol onClick={() => setTgl(p.ref_.hariIni)}>Hari ini</Tombol>
        <span className="text-redup">
          {namaHari(tgl)}, {fmtTanggal(tgl)}
        </span>
      </div>
      <Pesan teks={galat} />
      <Pesan teks={ok} jenis="ok" />
      {saya && !masaDepan && (
        <section className="panel">
          <h2 className="mb-3 text-lg font-extrabold">Standup saya</h2>
          <div className="grid gap-3 md:grid-cols-3">
            <Isian label="Yang dikerjakan kemarin">
              <textarea
                className={`${kelasInput} h-32`}
                value={form.kemarin}
                onChange={(e) => setForm({ ...form, kemarin: e.target.value })}
              />
            </Isian>
            <Isian label="Rencana hari ini">
              <textarea
                className={`${kelasInput} h-32`}
                value={form.hariIni}
                onChange={(e) => setForm({ ...form, hariIni: e.target.value })}
              />
            </Isian>
            <Isian label="Hambatan (kosongkan bila tidak ada)">
              <textarea
                className={`${kelasInput} h-32`}
                value={form.hambatan}
                onChange={(e) => setForm({ ...form, hambatan: e.target.value })}
              />
            </Isian>
          </div>
          <Tombol jenis="utama" onClick={() => void simpan()}>
            Simpan standup
          </Tombol>
        </section>
      )}
      {p.ref_.saya.peran === 'admin' && data && (
        <section className="panel">
          <h2 className="mb-3 text-lg font-extrabold">Standup tim ({lain.length})</h2>
          {data.belumIsi.length > 0 && (
            <p className="mb-3 text-sm text-amber-700 dark:text-amber-300">
              Belum mengisi: {data.belumIsi.map((b) => b.nama).join(', ')}
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {lain.map((l) => (
              <article key={l.id} className="border border-garis p-3 text-sm">
                <h3 className="font-semibold">{l.nama}</h3>
                <p className="mt-1 text-xs uppercase text-redup">Kemarin</p>
                <p className="whitespace-pre-wrap">{l.kemarin || '—'}</p>
                <p className="mt-1 text-xs uppercase text-redup">Hari ini</p>
                <p className="whitespace-pre-wrap">{l.hari_ini || '—'}</p>
                {l.hambatan.trim() && (
                  <>
                    <p className="mt-1 text-xs uppercase text-red-700 dark:text-red-400">Hambatan</p>
                    <p className="whitespace-pre-wrap text-red-700 dark:text-red-400">{l.hambatan}</p>
                  </>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
