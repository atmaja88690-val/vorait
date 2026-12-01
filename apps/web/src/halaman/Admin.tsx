import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, pesanGalat } from '../api';
import { Dialog, Isian, kelasInput, Lencana, Pesan, Tombol } from '../ui';

interface TimBaris {
  id: string;
  code: string;
  name: string;
  metode: 'scrum' | 'kanban';
  aktif: boolean;
  anggota: number;
}
interface Karyawan {
  id: string;
  nama: string;
  aktif: boolean;
  akun: string | null;
  email: string | null;
  admin: boolean | null;
  terkunci: boolean | null;
  terakhir: string | null;
  tim: string[];
}
interface FormKaryawan {
  id?: string;
  nama: string;
  email: string;
  sandiAwal: string;
  admin: boolean;
  aktif: boolean;
  timIds: string[];
  punyaAkun: boolean;
}

export function Admin(p: { muatRef: () => Promise<void> }) {
  const [tim, setTim] = useState<TimBaris[]>([]);
  const [kar, setKar] = useState<Karyawan[]>([]);
  const [tanpa, setTanpa] = useState<{ id: string; email: string; nama: string }[]>([]);
  const [galat, setGalat] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [fTim, setFTim] = useState<Partial<TimBaris> | null>(null);
  const [fKar, setFKar] = useState<FormKaryawan | null>(null);
  const [fReset, setFReset] = useState<{ id: string; nama: string; sandi: string } | null>(null);
  const [galatForm, setGalatForm] = useState<string | null>(null);

  const muat = useCallback(async () => {
    try {
      const [t, k] = await Promise.all([
        api<TimBaris[]>('GET', '/api/admin/teams'),
        api<{ karyawan: Karyawan[]; akunTanpaKaryawan: { id: string; email: string; nama: string }[] }>(
          'GET',
          '/api/admin/employees',
        ),
      ]);
      setTim(t);
      setKar(k.karyawan);
      setTanpa(k.akunTanpaKaryawan);
    } catch (e) {
      setGalat(pesanGalat(e));
    }
  }, []);
  useEffect(() => {
    void muat();
  }, [muat]);

  const selesai = async (pesan: string) => {
    setFTim(null);
    setFKar(null);
    setFReset(null);
    setOk(pesan);
    await muat();
    await p.muatRef();
  };

  const simpanTim = async (e: FormEvent) => {
    e.preventDefault();
    if (!fTim) return;
    try {
      if (fTim.id)
        await api('PATCH', `/api/admin/teams/${fTim.id}`, {
          name: fTim.name,
          metode: fTim.metode,
          aktif: fTim.aktif,
        });
      else await api('POST', '/api/admin/teams', { code: fTim.code, name: fTim.name, metode: fTim.metode });
      await selesai('Tim tersimpan.');
    } catch (x) {
      setGalatForm(pesanGalat(x));
    }
  };
  const simpanKar = async (e: FormEvent) => {
    e.preventDefault();
    if (!fKar) return;
    try {
      if (fKar.id)
        await api('PATCH', `/api/admin/employees/${fKar.id}`, {
          nama: fKar.nama,
          aktif: fKar.aktif,
          timIds: fKar.timIds,
          ...(fKar.punyaAkun ? { admin: fKar.admin } : {}),
        });
      else
        await api('POST', '/api/admin/employees', {
          nama: fKar.nama,
          email: fKar.email || null,
          sandiAwal: fKar.sandiAwal || null,
          admin: fKar.admin,
          timIds: fKar.timIds,
        });
      await selesai('Karyawan tersimpan.');
    } catch (x) {
      setGalatForm(pesanGalat(x));
    }
  };
  const reset = async (e: FormEvent) => {
    e.preventDefault();
    if (!fReset) return;
    try {
      await api('POST', `/api/admin/employees/${fReset.id}/reset-password`, { sandiBaru: fReset.sandi });
      await selesai(
        `Sandi ${fReset.nama} direset, kunci dibuka, sesinya diputus. Sampaikan sandi lewat jalur aman.`,
      );
    } catch (x) {
      setGalatForm(pesanGalat(x));
    }
  };
  const emailAda = fKar && !fKar.id && tanpa.some((t) => t.email === fKar.email.trim().toLowerCase());

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Karyawan &amp; Tim</h1>
      <Pesan teks={galat} />
      <Pesan teks={ok} jenis="ok" />
      <section className="rounded-lg bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center">
          <h2 className="font-semibold">Tim</h2>
          <div className="ml-auto">
            <Tombol
              jenis="utama"
              onClick={() => {
                setGalatForm(null);
                setFTim({ metode: 'scrum', aktif: true });
              }}
            >
              + Tim
            </Tombol>
          </div>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left">
            <tr>
              <th className="p-2">Kode</th>
              <th className="p-2">Nama</th>
              <th className="p-2">Metode bawaan</th>
              <th className="p-2">Anggota</th>
              <th className="p-2">Status</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {tim.map((t) => (
              <tr key={t.id} className="border-t">
                <td className="p-2 font-mono">{t.code}</td>
                <td className="p-2">{t.name}</td>
                <td className="p-2 capitalize">{t.metode}</td>
                <td className="p-2">{t.anggota}</td>
                <td className="p-2">
                  {t.aktif ? <Lencana teks="Aktif" warna="lime" /> : <Lencana teks="Nonaktif" />}
                </td>
                <td className="p-2 text-right">
                  <Tombol
                    kecil
                    onClick={() => {
                      setGalatForm(null);
                      setFTim(t);
                    }}
                  >
                    Ubah
                  </Tombol>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="rounded-lg bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center">
          <h2 className="font-semibold">Karyawan</h2>
          <div className="ml-auto">
            <Tombol
              jenis="utama"
              onClick={() => {
                setGalatForm(null);
                setFKar({
                  nama: '',
                  email: '',
                  sandiAwal: '',
                  admin: false,
                  aktif: true,
                  timIds: [],
                  punyaAkun: false,
                });
              }}
            >
              + Karyawan
            </Tombol>
          </div>
        </div>
        {tanpa.length > 0 && (
          <p className="mb-2 text-sm text-amber-800">
            Akun tanpa data karyawan: {tanpa.map((t) => t.email).join(', ')} — tambah karyawan dengan email
            yang sama untuk menautkannya.
          </p>
        )}
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left">
            <tr>
              <th className="p-2">Nama</th>
              <th className="p-2">Email login</th>
              <th className="p-2">Tim</th>
              <th className="p-2">Peran</th>
              <th className="p-2">Status</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {kar.map((k) => (
              <tr key={k.id} className="border-t">
                <td className="p-2">{k.nama}</td>
                <td className="p-2">{k.email ?? <span className="text-slate-400">tanpa akun</span>}</td>
                <td className="p-2">
                  {k.tim.map((t) => tim.find((x) => x.id === t)?.name ?? '?').join(', ') || '—'}
                </td>
                <td className="p-2">{k.admin ? 'Administrator' : k.akun ? 'Staf' : '—'}</td>
                <td className="space-x-1 p-2">
                  {k.aktif ? <Lencana teks="Aktif" warna="lime" /> : <Lencana teks="Nonaktif" />}
                  {k.terkunci && <Lencana teks="Terkunci" warna="maroon" />}
                </td>
                <td className="space-x-1 p-2 text-right">
                  <Tombol
                    kecil
                    onClick={() => {
                      setGalatForm(null);
                      setFKar({
                        id: k.id,
                        nama: k.nama,
                        email: k.email ?? '',
                        sandiAwal: '',
                        admin: Boolean(k.admin),
                        aktif: k.aktif,
                        timIds: k.tim,
                        punyaAkun: Boolean(k.akun),
                      });
                    }}
                  >
                    Ubah
                  </Tombol>
                  {k.akun && (
                    <Tombol
                      kecil
                      onClick={() => {
                        setGalatForm(null);
                        setFReset({ id: k.id, nama: k.nama, sandi: '' });
                      }}
                    >
                      Reset sandi
                    </Tombol>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <Dialog judul={fTim?.id ? 'Ubah tim' : 'Tim baru'} buka={fTim !== null} tutup={() => setFTim(null)}>
        {fTim && (
          <form onSubmit={simpanTim}>
            <Pesan teks={galatForm} />
            <Isian label="Kode (mis. HW, WEB)">
              <input
                className={`${kelasInput} uppercase`}
                required
                disabled={Boolean(fTim.id)}
                value={fTim.code ?? ''}
                onChange={(e) => setFTim({ ...fTim, code: e.target.value.toUpperCase() })}
              />
            </Isian>
            <Isian label="Nama tim">
              <input
                className={kelasInput}
                required
                value={fTim.name ?? ''}
                onChange={(e) => setFTim({ ...fTim, name: e.target.value })}
              />
            </Isian>
            <Isian label="Metode bawaan proyek">
              <select
                className={kelasInput}
                value={fTim.metode}
                onChange={(e) => setFTim({ ...fTim, metode: e.target.value as 'scrum' | 'kanban' })}
              >
                <option value="scrum">Scrum</option>
                <option value="kanban">Kanban</option>
              </select>
            </Isian>
            {fTim.id && (
              <label className="mb-3 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={fTim.aktif ?? true}
                  onChange={(e) => setFTim({ ...fTim, aktif: e.target.checked })}
                />{' '}
                Aktif
              </label>
            )}
            {!fTim.id && (
              <p className="mb-3 text-xs text-slate-500">
                Jenis item bawaan dibuat otomatis: Tugas, Bug, Story, Dukungan.
              </p>
            )}
            <Tombol type="submit" jenis="utama">
              Simpan
            </Tombol>
          </form>
        )}
      </Dialog>

      <Dialog
        judul={fKar?.id ? 'Ubah karyawan' : 'Karyawan baru'}
        buka={fKar !== null}
        tutup={() => setFKar(null)}
      >
        {fKar && (
          <form onSubmit={simpanKar}>
            <Pesan teks={galatForm} />
            <Isian label="Nama lengkap">
              <input
                className={kelasInput}
                required
                value={fKar.nama}
                onChange={(e) => setFKar({ ...fKar, nama: e.target.value })}
              />
            </Isian>
            {!fKar.id && (
              <>
                <Isian label="Email login (kosongkan bila karyawan tanpa akun)">
                  <input
                    type="email"
                    className={kelasInput}
                    value={fKar.email}
                    onChange={(e) => setFKar({ ...fKar, email: e.target.value })}
                  />
                </Isian>
                {fKar.email && !emailAda && (
                  <Isian label="Sandi awal (min. 12 karakter, tanpa nama email) — karyawan menggantinya sendiri">
                    <input
                      type="password"
                      autoComplete="new-password"
                      className={kelasInput}
                      required
                      value={fKar.sandiAwal}
                      onChange={(e) => setFKar({ ...fKar, sandiAwal: e.target.value })}
                    />
                  </Isian>
                )}
                {emailAda && (
                  <p className="mb-3 text-sm text-cyan-800">
                    Akun dengan email ini sudah ada — akan ditautkan ke karyawan ini.
                  </p>
                )}
              </>
            )}
            <fieldset className="mb-3">
              <legend className="mb-1 text-sm font-medium text-slate-700">Tim</legend>
              <div className="flex flex-wrap gap-3">
                {tim.map((t) => (
                  <label key={t.id} className="flex items-center gap-1 text-sm">
                    <input
                      type="checkbox"
                      checked={fKar.timIds.includes(t.id)}
                      onChange={(e) =>
                        setFKar({
                          ...fKar,
                          timIds: e.target.checked
                            ? [...fKar.timIds, t.id]
                            : fKar.timIds.filter((x) => x !== t.id),
                        })
                      }
                    />
                    {t.name}
                  </label>
                ))}
                {tim.length === 0 && <span className="text-sm text-slate-500">Belum ada tim.</span>}
              </div>
            </fieldset>
            {(fKar.punyaAkun || (!fKar.id && fKar.email && !emailAda)) && (
              <label className="mb-3 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={fKar.admin}
                  onChange={(e) => setFKar({ ...fKar, admin: e.target.checked })}
                />{' '}
                Administrator
              </label>
            )}
            {fKar.id && (
              <label className="mb-3 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={fKar.aktif}
                  onChange={(e) => setFKar({ ...fKar, aktif: e.target.checked })}
                />{' '}
                Aktif (nonaktif = tidak bisa masuk)
              </label>
            )}
            <Tombol type="submit" jenis="utama">
              Simpan
            </Tombol>
          </form>
        )}
      </Dialog>

      <Dialog
        judul={`Reset sandi ${fReset?.nama ?? ''}`}
        buka={fReset !== null}
        tutup={() => setFReset(null)}
      >
        {fReset && (
          <form onSubmit={reset}>
            <Pesan teks={galatForm} />
            <Isian label="Sandi baru (min. 12 karakter)">
              <input
                type="password"
                autoComplete="new-password"
                className={kelasInput}
                required
                value={fReset.sandi}
                onChange={(e) => setFReset({ ...fReset, sandi: e.target.value })}
              />
            </Isian>
            <Tombol type="submit" jenis="bahaya">
              Reset sandi
            </Tombol>
          </form>
        )}
      </Dialog>
    </div>
  );
}
