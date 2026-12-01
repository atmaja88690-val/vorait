import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, fmtTanggal, pesanGalat, type Ref } from '../api';
import { Dialog, Isian, kelasInput, kelasWarna, Lencana, Pesan, Tombol } from '../ui';

interface ProyekBaris {
  id: string;
  code: string;
  name: string;
  deskripsi: string | null;
  tim: string;
  nama_tim: string;
  metode: 'scrum' | 'kanban';
  pic: string | null;
  nama_pic: string | null;
  mulai: string | null;
  target: string | null;
  status: 'plan' | 'active' | 'hold' | 'done';
  jumlah_item: number;
  item_selesai: number;
  item_lewat: number;
}
interface Item {
  id: string;
  kunci: string;
  judul: string;
  status: string;
  kategori: string;
  prioritas: 'low' | 'medium' | 'high' | 'urgent';
  jenis: string;
  kode_jenis: string;
  pj: string | null;
  nama_pj: string | null;
  poin: number | null;
  progres: number;
  target: string | null;
  lewat_target: boolean;
}

const STATUS_PROYEK = { plan: 'Rencana', active: 'Aktif', hold: 'Ditahan', done: 'Selesai' } as const;
const PRIORITAS = { urgent: 'Mendesak', high: 'Tinggi', medium: 'Sedang', low: 'Rendah' } as const;
const WARNA_PRIORITAS = { urgent: 'maroon', high: 'amber', medium: 'navy', low: 'slate' } as const;
const POIN = [0, 1, 2, 3, 5, 8, 13];

export function Proyek(p: { ref_: Ref; muatRef: () => Promise<void> }) {
  const [daftar, setDaftar] = useState<ProyekBaris[] | null>(null);
  const [pilih, setPilih] = useState<string | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<ProyekBaris> | null>(null);
  const [galatForm, setGalatForm] = useState<string | null>(null);

  const muat = useCallback(async () => {
    try {
      setDaftar(await api<ProyekBaris[]>('GET', '/api/projects'));
    } catch (e) {
      setGalat(pesanGalat(e));
    }
  }, []);
  useEffect(() => {
    void muat();
  }, [muat]);

  const simpan = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const badan = {
      name: form.name,
      deskripsi: form.deskripsi || null,
      metode: form.metode,
      picId: form.pic || null,
      mulai: form.mulai || null,
      target: form.target || null,
      status: form.status,
    };
    try {
      if (form.id) await api('PATCH', `/api/projects/${form.id}`, badan);
      else await api('POST', '/api/projects', { ...badan, code: form.code, timId: form.tim });
      setForm(null);
      await Promise.all([muat(), p.muatRef()]);
    } catch (x) {
      setGalatForm(pesanGalat(x));
    }
  };

  const proyek = daftar?.find((x) => x.id === pilih);
  if (proyek)
    return (
      <Papan
        ref_={p.ref_}
        proyek={proyek}
        kembali={() => {
          setPilih(null);
          void muat();
        }}
      />
    );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-bold">Proyek</h1>
        <div className="ml-auto">
          <Tombol
            jenis="utama"
            disabled={p.ref_.tim.length === 0}
            onClick={() => {
              setGalatForm(null);
              setForm({
                tim: p.ref_.tim[0]?.id ?? '',
                metode: p.ref_.tim[0]?.metode ?? 'scrum',
                status: 'active',
                mulai: p.ref_.hariIni,
              });
            }}
          >
            + Proyek
          </Tombol>
        </div>
      </div>
      {p.ref_.tim.length === 0 && (
        <Pesan teks="Belum ada tim. Administrator membuat tim dulu di menu Karyawan & Tim." />
      )}
      <Pesan teks={galat} />
      <div className="overflow-x-auto rounded-lg bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left">
            <tr>
              <th className="p-2">Kode</th>
              <th className="p-2">Nama</th>
              <th className="p-2">Tim</th>
              <th className="p-2">Metode</th>
              <th className="p-2">PIC</th>
              <th className="p-2">Target</th>
              <th className="p-2">Status</th>
              <th className="p-2">Item</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {daftar?.length === 0 && (
              <tr>
                <td colSpan={9} className="p-4 text-slate-500">
                  Belum ada proyek.
                </td>
              </tr>
            )}
            {daftar?.map((x) => (
              <tr key={x.id} className="border-t hover:bg-slate-50">
                <td className="p-2 font-mono">{x.code}</td>
                <td className="p-2">
                  <button
                    type="button"
                    className="font-medium text-navy-700 hover:underline"
                    onClick={() => setPilih(x.id)}
                  >
                    {x.name}
                  </button>
                </td>
                <td className="p-2">{x.nama_tim}</td>
                <td className="p-2 capitalize">{x.metode}</td>
                <td className="p-2">{x.nama_pic ?? '—'}</td>
                <td className="p-2">{fmtTanggal(x.target)}</td>
                <td className="p-2">
                  <Lencana
                    teks={STATUS_PROYEK[x.status]}
                    warna={x.status === 'active' ? 'cyan' : x.status === 'done' ? 'lime' : 'slate'}
                  />
                </td>
                <td className="p-2">
                  {x.item_selesai}/{x.jumlah_item}
                  {x.item_lewat > 0 && <span className="ml-1 text-maroon-700">({x.item_lewat} lewat)</span>}
                </td>
                <td className="space-x-1 p-2 text-right">
                  <Tombol kecil onClick={() => setPilih(x.id)}>
                    Papan
                  </Tombol>
                  <Tombol
                    kecil
                    onClick={() => {
                      setGalatForm(null);
                      setForm(x);
                    }}
                  >
                    Ubah
                  </Tombol>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog
        judul={form?.id ? `Ubah proyek ${form.code ?? ''}` : 'Proyek baru'}
        buka={form !== null}
        tutup={() => setForm(null)}
      >
        {form && (
          <form onSubmit={simpan}>
            <Pesan teks={galatForm} />
            <div className="grid grid-cols-2 gap-3">
              <Isian label="Kode (awalan item, mis. WEB)">
                <input
                  className={`${kelasInput} uppercase`}
                  required
                  disabled={Boolean(form.id)}
                  maxLength={20}
                  value={form.code ?? ''}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                />
              </Isian>
              <Isian label="Tim">
                <select
                  className={kelasInput}
                  disabled={Boolean(form.id)}
                  value={form.tim ?? ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      tim: e.target.value,
                      metode: p.ref_.tim.find((t) => t.id === e.target.value)?.metode ?? 'scrum',
                    })
                  }
                >
                  {p.ref_.tim.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Isian>
            </div>
            <Isian label="Nama proyek">
              <input
                className={kelasInput}
                required
                maxLength={150}
                value={form.name ?? ''}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Isian>
            <Isian label="Deskripsi">
              <textarea
                className={`${kelasInput} h-20`}
                value={form.deskripsi ?? ''}
                onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
              />
            </Isian>
            <div className="grid grid-cols-2 gap-3">
              <Isian label="Metode">
                <select
                  className={kelasInput}
                  value={form.metode ?? 'scrum'}
                  onChange={(e) => setForm({ ...form, metode: e.target.value as 'scrum' | 'kanban' })}
                >
                  <option value="scrum">Scrum</option>
                  <option value="kanban">Kanban</option>
                </select>
              </Isian>
              <Isian label="PIC">
                <select
                  className={kelasInput}
                  value={form.pic ?? ''}
                  onChange={(e) => setForm({ ...form, pic: e.target.value })}
                >
                  <option value="">—</option>
                  {p.ref_.karyawan.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.nama}
                    </option>
                  ))}
                </select>
              </Isian>
              <Isian label="Mulai">
                <input
                  type="date"
                  className={kelasInput}
                  value={form.mulai ?? ''}
                  onChange={(e) => setForm({ ...form, mulai: e.target.value })}
                />
              </Isian>
              <Isian label="Target">
                <input
                  type="date"
                  className={kelasInput}
                  value={form.target ?? ''}
                  onChange={(e) => setForm({ ...form, target: e.target.value })}
                />
              </Isian>
              <Isian label="Status">
                <select
                  className={kelasInput}
                  value={form.status ?? 'active'}
                  onChange={(e) => setForm({ ...form, status: e.target.value as ProyekBaris['status'] })}
                >
                  {Object.entries(STATUS_PROYEK).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Isian>
            </div>
            <Tombol type="submit" jenis="utama">
              Simpan
            </Tombol>
          </form>
        )}
      </Dialog>
    </div>
  );
}

function Papan(p: { ref_: Ref; proyek: ProyekBaris; kembali: () => void }) {
  const [item, setItem] = useState<Item[]>([]);
  const [galat, setGalat] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<Item> | null>(null);
  const [galatForm, setGalatForm] = useState<string | null>(null);
  const [seret, setSeret] = useState<string | null>(null);
  const [hanyaSaya, setHanyaSaya] = useState(false);
  const kolom = p.ref_.status.filter((s) => s.metode === p.proyek.metode);
  const jenis = p.ref_.jenisItem
    .filter((j) => j.tim === p.proyek.tim)
    .sort((a, b) => Number(b.code === 'TASK') - Number(a.code === 'TASK'));

  const muat = useCallback(async () => {
    try {
      setItem((await api<{ item: Item[] }>('GET', `/api/projects/${p.proyek.id}/board`)).item);
    } catch (e) {
      setGalat(pesanGalat(e));
    }
  }, [p.proyek.id]);
  useEffect(() => {
    void muat();
  }, [muat]);

  const pindah = async (id: string, status: string) => {
    const lama = item.find((i) => i.id === id);
    if (!lama || lama.status === status) return;
    setGalat(null);
    setItem((xs) => xs.map((i) => (i.id === id ? { ...i, status } : i)));
    try {
      await api('PATCH', `/api/items/${id}`, { status });
      await muat();
    } catch (e) {
      setGalat(pesanGalat(e));
      await muat(); // kartu kembali ke posisi semula (FR-31)
    }
  };

  const simpan = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const badan = {
      judul: form.judul,
      jenisId: form.jenis || undefined,
      pjId: form.pj || null,
      prioritas: form.prioritas,
      poin: form.poin ?? null,
      target: form.target || null,
      status: form.status,
      progres: form.progres,
    };
    try {
      if (form.id) await api('PATCH', `/api/items/${form.id}`, badan);
      else await api('POST', `/api/projects/${p.proyek.id}/items`, badan);
      setForm(null);
      await muat();
    } catch (x) {
      setGalatForm(pesanGalat(x));
    }
  };
  const hapus = async () => {
    if (!form?.id || !confirm(`Hapus item ${form.kunci}?`)) return;
    try {
      await api('DELETE', `/api/items/${form.id}`);
      setForm(null);
      await muat();
    } catch (x) {
      setGalatForm(pesanGalat(x));
    }
  };
  const tampil = item.filter((i) => !hanyaSaya || i.pj === p.ref_.saya.employeeId);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tombol onClick={p.kembali}>‹ Proyek</Tombol>
        <h1 className="text-xl font-bold">
          <span className="font-mono">{p.proyek.code}</span> · {p.proyek.name}
        </h1>
        <Lencana teks={p.proyek.metode === 'scrum' ? 'Scrum' : 'Kanban'} warna="purple" />
        <label className="ml-auto flex items-center gap-1 text-sm">
          <input type="checkbox" checked={hanyaSaya} onChange={(e) => setHanyaSaya(e.target.checked)} /> Item
          saya
        </label>
        <Tombol
          jenis="utama"
          onClick={() => {
            setGalatForm(null);
            setForm({
              prioritas: 'medium',
              jenis: jenis[0]?.id ?? '',
              status: kolom[0]?.code ?? '',
              progres: 0,
              pj: p.ref_.saya.employeeId,
            });
          }}
        >
          + Item
        </Tombol>
      </div>
      <Pesan teks={galat} />
      <div className="flex gap-3 overflow-x-auto pb-2">
        {kolom.map((k) => {
          const isi = tampil.filter((i) => i.status === k.code);
          const poin = isi.reduce((a, i) => a + (i.poin ?? 0), 0);
          return (
            <section
              key={k.code}
              className={`flex w-64 shrink-0 flex-col rounded-lg bg-slate-200/70 ${seret ? 'outline-dashed outline-1 outline-slate-400' : ''}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('text/plain');
                setSeret(null);
                if (id) void pindah(id, k.code);
              }}
            >
              <header
                className={`rounded-t-lg border-b px-2 py-1.5 text-sm font-semibold ${kelasWarna(k.warna)}`}
              >
                {k.name}{' '}
                <span className="font-normal">
                  ({isi.length}
                  {poin ? ` · ${poin} poin` : ''})
                </span>
                {k.wip !== null && isi.length > k.wip && (
                  <span className="ml-1 text-maroon-700">melebihi WIP {k.wip}</span>
                )}
              </header>
              <div className="min-h-24 flex-1 space-y-2 p-2">
                {isi.map((i) => (
                  <article
                    key={i.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', i.id);
                      setSeret(i.id);
                    }}
                    onDragEnd={() => setSeret(null)}
                    onClick={() => {
                      setGalatForm(null);
                      setForm(i);
                    }}
                    className={`cursor-pointer rounded border bg-white p-2 text-sm shadow-sm hover:border-navy-700 ${i.lewat_target ? 'border-red-400' : 'border-slate-200'}`}
                  >
                    <div className="flex items-center gap-1 text-xs text-slate-500">
                      <span className="font-mono">{i.kunci}</span>
                      <span>{i.kode_jenis}</span>
                      <span className="ml-auto">
                        <Lencana teks={PRIORITAS[i.prioritas]} warna={WARNA_PRIORITAS[i.prioritas]} />
                      </span>
                    </div>
                    <p className="my-1 font-medium">{i.judul}</p>
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <span className="truncate">{i.nama_pj ?? 'Belum ditugaskan'}</span>
                      {i.poin !== null && <span className="rounded bg-slate-100 px-1">{i.poin} poin</span>}
                      {i.target && (
                        <span className={`ml-auto ${i.lewat_target ? 'text-maroon-700' : ''}`}>
                          {fmtTanggal(i.target)}
                        </span>
                      )}
                    </div>
                    {i.progres > 0 && i.progres < 100 && (
                      <div className="mt-1 h-1 rounded bg-slate-200">
                        <div
                          className={`h-1 rounded bg-cyan-600 ${LEBAR[Math.round(i.progres / 10)] ?? 'w-0'}`}
                        />
                      </div>
                    )}
                    {/* alternatif keyboard untuk seret */}
                    <select
                      aria-label={`Pindahkan ${i.kunci}`}
                      className="mt-1 w-full rounded border border-slate-200 text-xs"
                      value={i.status}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => void pindah(i.id, e.target.value)}
                    >
                      {kolom.map((c) => (
                        <option key={c.code} value={c.code}>
                          → {c.name}
                        </option>
                      ))}
                    </select>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <Dialog
        judul={form?.id ? `Item ${form.kunci ?? ''}` : 'Item baru'}
        buka={form !== null}
        tutup={() => setForm(null)}
      >
        {form && (
          <form onSubmit={simpan}>
            <Pesan teks={galatForm} />
            <Isian label="Judul">
              <input
                className={kelasInput}
                required
                maxLength={200}
                value={form.judul ?? ''}
                onChange={(e) => setForm({ ...form, judul: e.target.value })}
              />
            </Isian>
            <div className="grid grid-cols-2 gap-3">
              <Isian label="Jenis">
                <select
                  className={kelasInput}
                  value={form.jenis ?? ''}
                  onChange={(e) => setForm({ ...form, jenis: e.target.value })}
                >
                  {jenis.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.name}
                    </option>
                  ))}
                </select>
              </Isian>
              <Isian label="Status">
                <select
                  className={kelasInput}
                  value={form.status ?? ''}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                >
                  {kolom.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Isian>
              <Isian label="Penanggung jawab">
                <select
                  className={kelasInput}
                  value={form.pj ?? ''}
                  onChange={(e) => setForm({ ...form, pj: e.target.value || null })}
                >
                  <option value="">—</option>
                  {p.ref_.karyawan.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.nama}
                    </option>
                  ))}
                </select>
              </Isian>
              <Isian label="Prioritas">
                <select
                  className={kelasInput}
                  value={form.prioritas ?? 'medium'}
                  onChange={(e) => setForm({ ...form, prioritas: e.target.value as Item['prioritas'] })}
                >
                  {Object.entries(PRIORITAS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Isian>
              <Isian label="Story point">
                <select
                  className={kelasInput}
                  value={form.poin ?? ''}
                  onChange={(e) =>
                    setForm({ ...form, poin: e.target.value === '' ? null : Number(e.target.value) })
                  }
                >
                  <option value="">—</option>
                  {POIN.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </Isian>
              <Isian label="Target">
                <input
                  type="date"
                  className={kelasInput}
                  value={form.target ?? ''}
                  onChange={(e) => setForm({ ...form, target: e.target.value })}
                />
              </Isian>
            </div>
            <Isian label={`Progres: ${form.progres ?? 0}%`}>
              <input
                type="range"
                min={0}
                max={100}
                step={10}
                className="w-full"
                value={form.progres ?? 0}
                onChange={(e) => setForm({ ...form, progres: Number(e.target.value) })}
              />
            </Isian>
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
          </form>
        )}
      </Dialog>
    </div>
  );
}

const LEBAR = [
  'w-0',
  'w-[10%]',
  'w-[20%]',
  'w-[30%]',
  'w-[40%]',
  'w-1/2',
  'w-[60%]',
  'w-[70%]',
  'w-[80%]',
  'w-[90%]',
  'w-full',
];
