import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  CalendarDays,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  SunMoon,
  X,
  type LucideIcon,
} from 'lucide-react';
import { api, pesanGalat, type Pengguna, type Ref } from './api';
import type { FormEvent } from 'react';
import { GantiSandi, Pemberitahuan } from './App';
import {
  Dialog,
  Isian,
  kelasInput,
  LABEL_TEMA,
  Pesan,
  SegarKonteks,
  Tombol,
  useLayarKecil,
  useTema,
  type Tema,
} from './ui';
import { Beranda } from './halaman/Beranda';
import { Kalender } from './halaman/Kalender';
import { Standup } from './halaman/Standup';
import { Papan, Proyek } from './halaman/Proyek';
import { Admin } from './halaman/Admin';

/** Jenis halaman yang bisa dibuka sebagai tab kerja (FR-70, pola Nuraline). */
type Jenis = 'beranda' | 'kalender' | 'standup' | 'proyek' | 'papan' | 'karyawan' | 'tim';
interface Tab {
  id: string; // 'kalender' | 'papan:<uuid>'
  jenis: Jenis;
  judul: string;
  proyekId?: string;
}
type Modul = 'beranda' | 'kegiatan' | 'proyek' | 'sistem';

const MENU: Record<Jenis, string> = {
  beranda: 'Beranda',
  kalender: 'Kalender',
  standup: 'Standup',
  proyek: 'Daftar proyek',
  papan: 'Papan',
  karyawan: 'Karyawan',
  tim: 'Tim',
};
const MODUL: {
  id: Modul;
  judul: string;
  ikon: LucideIcon;
  admin?: boolean;
  grup: { judul: string; isi: Jenis[] }[];
}[] = [
  {
    id: 'beranda',
    judul: 'Beranda',
    ikon: LayoutDashboard,
    grup: [{ judul: 'Ringkasan', isi: ['beranda'] }],
  },
  {
    id: 'kegiatan',
    judul: 'Kegiatan',
    ikon: CalendarDays,
    grup: [{ judul: 'Kegiatan harian', isi: ['kalender', 'standup'] }],
  },
  { id: 'proyek', judul: 'Proyek', ikon: FolderKanban, grup: [{ judul: 'Proyek & papan', isi: ['proyek'] }] },
  {
    id: 'sistem',
    judul: 'Sistem',
    ikon: Settings,
    admin: true,
    grup: [{ judul: 'Data master', isi: ['karyawan', 'tim'] }],
  },
];
const modulDari = (j: Jenis): Modul =>
  j === 'kalender' || j === 'standup'
    ? 'kegiatan'
    : j === 'proyek' || j === 'papan'
      ? 'proyek'
      : j === 'karyawan' || j === 'tim'
        ? 'sistem'
        : 'beranda';

const MAKS_TAB = 10;
const IKON_TEMA: Record<Tema, LucideIcon> = { otomatis: SunMoon, terang: Sun, gelap: Moon };
const KUNCI_TAB = 'vora-tab';

function tabAwal(admin: boolean): { tab: Tab[]; aktif: string } {
  try {
    const s = JSON.parse(sessionStorage.getItem(KUNCI_TAB) ?? 'null') as { tab: Tab[]; aktif: string } | null;
    const sah = s?.tab.filter((t) => MENU[t.jenis] && (admin || modulDari(t.jenis) !== 'sistem'));
    const pertama = sah?.[0];
    if (sah && pertama)
      return { tab: sah, aktif: sah.some((t) => t.id === s?.aktif) ? (s?.aktif ?? pertama.id) : pertama.id };
  } catch {
    /* sesi baru */
  }
  return { tab: [{ id: 'beranda', jenis: 'beranda', judul: 'Beranda' }], aktif: 'beranda' };
}

/** Indikator "Live": API & DB menjawab (cek tiap 60 detik). */
function useLive() {
  const [live, setLive] = useState<boolean | null>(null);
  useEffect(() => {
    let hidup = true;
    const cek = () =>
      fetch('/api/health')
        .then((r) => r.json() as Promise<{ db?: string }>)
        .then((j) => hidup && setLive(j.db === 'ok'))
        .catch(() => hidup && setLive(false));
    void cek();
    const t = setInterval(() => void cek(), 60_000);
    return () => {
      hidup = false;
      clearInterval(t);
    };
  }, []);
  return live;
}

export function Shell(p: {
  user: Pengguna;
  setUser: (u: Pengguna | null) => void;
  muatUlang: () => Promise<void>;
}) {
  const admin = p.user.peran === 'admin';
  const [{ tab, aktif }, setTabs] = useState(() => tabAwal(admin));
  const [ref, setRef] = useState<Ref | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [sandi, setSandi] = useState(false);
  const [tema, gantiTema] = useTema();
  const live = useLive();
  const kecil = useLayarKecil();
  const [akun, setAkun] = useState(false);
  const [taut, setTaut] = useState<{ nama: string; timIds: string[]; galat: string | null } | null>(null);
  const kirimTaut = async (e: FormEvent) => {
    e.preventDefault();
    if (!taut) return;
    try {
      await api('POST', '/api/admin/link-self', { nama: taut.nama, timIds: taut.timIds });
      setTaut(null);
      await p.muatUlang();
      await muatRef();
    } catch (x) {
      setTaut({ ...taut, galat: pesanGalat(x) });
    }
  };
  const [versi, setVersi] = useState(0);
  useEffect(() => setVersi((v) => v + 1), [aktif]);

  const muatRef = useCallback(async () => {
    try {
      setRef(await api<Ref>('GET', '/api/ref'));
    } catch (e) {
      setGalat(pesanGalat(e));
    }
  }, []);
  useEffect(() => {
    void muatRef();
  }, [muatRef]);
  useEffect(() => {
    try {
      sessionStorage.setItem(KUNCI_TAB, JSON.stringify({ tab, aktif }));
    } catch {
      /* abaikan */
    }
  }, [tab, aktif]);

  // Riwayat peramban: tombol Kembali (termasuk tombol back Android di aplikasi Capacitor) kembali ke tab sebelumnya
  useEffect(() => {
    const kembali = (e: PopStateEvent) => {
      const id = (e.state as { vora?: string } | null)?.vora;
      setTabs((s) => (id && s.tab.some((x) => x.id === id) ? { ...s, aktif: id } : s));
    };
    history.replaceState({ vora: aktif }, '');
    window.addEventListener('popstate', kembali);
    return () => window.removeEventListener('popstate', kembali);
  }, []);
  const catatRiwayat = (id: string) => {
    if ((history.state as { vora?: string } | null)?.vora !== id) history.pushState({ vora: id }, '');
  };
  const pilihTab = (id: string) => {
    catatRiwayat(id);
    setTabs((s) => ({ ...s, aktif: id }));
  };

  const buka = useCallback((t: Tab) => {
    if ((history.state as { vora?: string } | null)?.vora !== t.id) history.pushState({ vora: t.id }, '');
    setTabs((s) => {
      if (s.tab.some((x) => x.id === t.id)) return { tab: s.tab, aktif: t.id };
      let isi = [...s.tab, t];
      if (isi.length > MAKS_TAB) isi = isi.filter((x, i) => i !== isi.findIndex((y) => y.id !== s.aktif)); // tutup tab tertua
      return { tab: isi, aktif: t.id };
    });
  }, []);
  const bukaMenu = (j: Jenis) => buka({ id: j, jenis: j, judul: MENU[j] });
  const tutup = (id: string) =>
    setTabs((s) => {
      const i = s.tab.findIndex((x) => x.id === id);
      const isi = s.tab.filter((x) => x.id !== id);
      if (isi.length === 0)
        return { tab: [{ id: 'beranda', jenis: 'beranda', judul: 'Beranda' }], aktif: 'beranda' };
      return { tab: isi, aktif: s.aktif === id ? (isi[Math.max(0, i - 1)]?.id ?? 'beranda') : s.aktif };
    });

  const tabAktif = tab.find((t) => t.id === aktif) ?? tab[0];
  const modulAktif = tabAktif ? modulDari(tabAktif.jenis) : 'beranda';
  const modul = MODUL.find((m) => m.id === modulAktif) ?? MODUL[0];
  const keluar = async () => {
    await api('POST', '/api/auth/logout').catch(() => undefined);
    try {
      sessionStorage.removeItem(KUNCI_TAB);
    } catch {
      /* abaikan */
    }
    p.setUser(null);
  };

  const isi = (t: Tab): ReactNode => {
    if (!ref) return null;
    switch (t.jenis) {
      case 'beranda':
        return <Beranda ref_={ref} buka={(j) => bukaMenu(j)} />;
      case 'kalender':
        return <Kalender ref_={ref} />;
      case 'standup':
        return <Standup ref_={ref} />;
      case 'proyek':
        return (
          <Proyek
            ref_={ref}
            muatRef={muatRef}
            bukaPapan={(pr) =>
              buka({ id: `papan:${pr.id}`, jenis: 'papan', judul: `Papan ${pr.code}`, proyekId: pr.id })
            }
          />
        );
      case 'papan':
        return t.proyekId ? <Papan ref_={ref} proyekId={t.proyekId} /> : null;
      case 'karyawan':
      case 'tim':
        return (
          <Admin
            bagian={t.jenis}
            muatRef={async () => {
              await muatRef();
              await p.muatUlang();
            }}
          />
        );
    }
  };

  const IkonTema = IKON_TEMA[tema];
  const tombolTema = (
    <button
      type="button"
      onClick={gantiTema}
      className="border border-white/40 p-2 hover:bg-white/10 md:p-1.5"
      aria-label={`${LABEL_TEMA[tema]} — ketuk untuk mengganti`}
      title={`${LABEL_TEMA[tema]} (otomatis → terang → gelap)`}
    >
      <IkonTema size={16} />
    </button>
  );
  const indikatorLive = (
    <span
      className={`flex items-center gap-1.5 border px-2 py-1 text-xs font-bold ${live === false ? 'border-red-300 bg-red-600/30' : 'border-white/40 bg-white/10'}`}
      title={live === false ? 'API atau database tidak menjawab' : 'API & database menjawab'}
    >
      <span
        className={`h-2 w-2 rounded-full ${live === false ? 'bg-red-400' : live ? 'bg-lime-400' : 'bg-white/40'}`}
      />
      <span className={kecil ? 'sr-only' : ''}>{live === false ? 'Terputus' : 'Live'}</span>
    </span>
  );
  const modulTampil = MODUL.filter((m) => !m.admin || admin);
  const subMenu = modul?.grup.flatMap((g) => g.isi) ?? [];

  return (
    <div className="flex min-h-[100dvh] flex-col">
      {/* bilah atas */}
      <header className="aman-atas sticky top-0 z-20 bg-primer text-white md:static">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 md:px-5 md:py-2.5">
          <span className="mr-2 truncate text-base font-extrabold tracking-tight md:mr-4 md:text-lg">
            {kecil ? 'Kegiatan IT Vora' : 'Kegiatan Tim IT Vora'}
          </span>
          {!kecil && (
            <nav className="flex flex-wrap gap-1" aria-label="Modul">
              {modulTampil.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => bukaMenu(m.grup[0]?.isi[0] ?? 'beranda')}
                  className={`flex items-center gap-2 px-3.5 py-2 text-[15px] font-semibold ${
                    m.id === modulAktif
                      ? 'bg-white text-primer shadow-[2px_2px_0_0_rgba(0,0,0,0.35)]'
                      : 'text-white/90 hover:bg-white/10'
                  }`}
                >
                  <m.ikon size={18} aria-hidden />
                  {m.judul}
                </button>
              ))}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-2">
            {indikatorLive}
            {kecil ? (
              <>
                {tombolTema}
                <button
                  type="button"
                  onClick={() => setAkun(true)}
                  className="border border-white/40 p-2"
                  aria-label="Menu akun"
                >
                  <Menu size={16} />
                </button>
              </>
            ) : (
              <>
                <span className="px-1 text-sm">
                  {p.user.nama}{' '}
                  <span className="ml-1 text-xs font-bold uppercase tracking-wider text-white/70">
                    {admin ? 'Administrator' : 'Staf'}
                  </span>
                </span>
                {tombolTema}
                <button
                  type="button"
                  onClick={() => setSandi(true)}
                  className="flex items-center gap-1.5 border border-white/40 px-2.5 py-1.5 text-sm hover:bg-white/10"
                >
                  <KeyRound size={15} aria-hidden /> Ganti sandi
                </button>
                <button
                  type="button"
                  onClick={() => void keluar()}
                  className="flex items-center gap-1.5 border-2 border-white bg-white px-3 py-1.5 text-sm font-semibold text-primer shadow-[2px_2px_0_0_rgba(0,0,0,0.35)]"
                >
                  <LogOut size={15} aria-hidden /> Keluar
                </button>
              </>
            )}
          </div>
        </div>
        {/* HP: sub-menu modul sebagai segmen di bawah bilah atas */}
        {kecil && (subMenu.length > 1 || tabAktif?.jenis === 'papan') && (
          <div className="flex gap-1 overflow-x-auto bg-primer2/40 px-3 py-1.5">
            {subMenu.map((j) => {
              const on = tabAktif?.jenis === j;
              return (
                <button
                  key={j}
                  type="button"
                  onClick={() => bukaMenu(j)}
                  className={`shrink-0 px-3 py-1.5 text-sm font-semibold ${on ? 'bg-white text-primer' : 'text-white/90'}`}
                >
                  {MENU[j]}
                </button>
              );
            })}
            {tabAktif?.jenis === 'papan' && (
              <span className="shrink-0 bg-white px-3 py-1.5 text-sm font-semibold text-primer">
                {tabAktif.judul}
              </span>
            )}
          </div>
        )}
      </header>

      <div className="flex flex-1">
        {/* sidebar modul (layar lebar) */}
        <aside className="hidden w-60 shrink-0 border-r border-garis bg-panel px-3 py-5 md:block">
          <h2 className="mb-3 px-2 text-lg font-extrabold">{modul?.judul}</h2>
          {modul?.grup.map((g) => (
            <div key={g.judul} className="mb-4">
              <h3 className="mb-2 px-2 text-xs font-bold uppercase tracking-wider text-redup">{g.judul}</h3>
              {g.isi.map((j) => {
                const on = tabAktif?.jenis === j || (j === 'proyek' && tabAktif?.jenis === 'papan');
                return (
                  <button
                    key={j}
                    type="button"
                    onClick={() => bukaMenu(j)}
                    className={`mb-1 block w-full px-3 py-2.5 text-left text-[15px] ${
                      on
                        ? 'bg-primer2 font-bold text-white shadow-[3px_3px_0_0_rgb(var(--c-tepi))]'
                        : 'hover:bg-panel2'
                    }`}
                  >
                    {MENU[j]}
                  </button>
                );
              })}
            </div>
          ))}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* tab kerja (layar lebar) */}
          {!kecil && (
            <div
              className="flex items-end gap-1 overflow-x-auto border-b-2 border-tepi/60 bg-panel px-4 pt-2"
              role="tablist"
            >
              {tab.map((t) => (
                <div
                  key={t.id}
                  className={`flex shrink-0 items-center gap-2 border border-b-0 px-3 py-2 text-[15px] ${
                    t.id === aktif
                      ? '-mb-[2px] border-tepi/60 border-b-panel bg-latar font-bold'
                      : 'border-transparent text-redup hover:text-teks'
                  }`}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={t.id === aktif}
                    onClick={() => pilihTab(t.id)}
                  >
                    {t.judul}
                  </button>
                  <button
                    type="button"
                    onClick={() => tutup(t.id)}
                    className="text-redup hover:text-red-600"
                    aria-label={`Tutup ${t.judul}`}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <main className={`min-w-0 flex-1 p-3 md:p-6 ${kecil ? 'pb-24' : ''}`}>
            <Pesan teks={galat} />
            {!p.user.employeeId &&
              (admin ? (
                <div className="mb-4 flex flex-wrap items-center gap-3 border-l-4 border-amber-500 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200">
                  <span className="flex-1">
                    Akun Anda belum terhubung ke data karyawan, jadi belum bisa mengisi standup dan kegiatan
                    sendiri.
                  </span>
                  <Tombol
                    jenis="utama"
                    onClick={() =>
                      setTaut({
                        nama: p.user.nama === 'Administrator' ? '' : p.user.nama,
                        timIds: [],
                        galat: null,
                      })
                    }
                  >
                    Tautkan akun saya
                  </Tombol>
                </div>
              ) : (
                <Pesan
                  jenis="info"
                  teks="Akun Anda belum terhubung ke data karyawan — hubungi Administrator."
                />
              ))}
            {/* tab tetap terpasang agar isian yang belum disimpan tidak hilang saat berpindah tab */}
            {tab.map((t) => (
              <section key={t.id} hidden={t.id !== aktif}>
                <SegarKonteks.Provider value={t.id === aktif ? versi : -1}>{isi(t)}</SegarKonteks.Provider>
              </section>
            ))}
          </main>
        </div>
      </div>

      {/* HP: navigasi bawah */}
      {kecil && (
        <nav
          aria-label="Modul"
          className="aman-bawah fixed inset-x-0 bottom-0 z-20 border-t-2 border-tepi bg-panel"
        >
          <div className="flex">
            {modulTampil.map((m) => {
              const on = m.id === modulAktif;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => bukaMenu(m.grup[0]?.isi[0] ?? 'beranda')}
                  aria-current={on ? 'page' : undefined}
                  className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-semibold ${on ? 'bg-primer2 text-white' : 'text-redup'}`}
                >
                  <m.ikon size={22} aria-hidden />
                  {m.judul}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <Dialog judul="Tautkan akun saya" buka={taut !== null} tutup={() => setTaut(null)}>
        {taut && (
          <form onSubmit={kirimTaut}>
            <Pesan teks={taut.galat} />
            <p className="mb-3 text-sm text-redup">
              Membuat data karyawan untuk akun <b>{p.user.email}</b> yang sedang Anda pakai. Sandi tidak
              berubah.
            </p>
            <Isian label="Nama lengkap (tampil di kalender & standup)">
              <input
                className={kelasInput}
                required
                maxLength={120}
                value={taut.nama}
                onChange={(e) => setTaut({ ...taut, nama: e.target.value })}
              />
            </Isian>
            <fieldset className="mb-4">
              <legend className="mb-1 text-sm font-bold">Tim (boleh dikosongkan, bisa diatur nanti)</legend>
              <div className="flex flex-wrap gap-3">
                {ref?.tim.map((t) => (
                  <label key={t.id} className="flex items-center gap-1 text-sm">
                    <input
                      type="checkbox"
                      checked={taut.timIds.includes(t.id)}
                      onChange={(e) =>
                        setTaut({
                          ...taut,
                          timIds: e.target.checked
                            ? [...taut.timIds, t.id]
                            : taut.timIds.filter((x) => x !== t.id),
                        })
                      }
                    />
                    {t.name}
                  </label>
                ))}
              </div>
            </fieldset>
            <Tombol type="submit" jenis="utama">
              Tautkan
            </Tombol>
          </form>
        )}
      </Dialog>
      <Dialog judul="Akun" buka={akun} tutup={() => setAkun(false)}>
        <p className="font-bold">{p.user.nama}</p>
        <p className="mb-4 text-sm text-redup">
          {p.user.email} · {admin ? 'Administrator' : 'Staf'}
        </p>
        <div className="flex flex-col gap-2">
          <Tombol onClick={gantiTema}>
            <IkonTema size={16} /> {LABEL_TEMA[tema]}
          </Tombol>
          <Tombol
            onClick={() => {
              setAkun(false);
              setSandi(true);
            }}
          >
            <KeyRound size={16} /> Ganti sandi
          </Tombol>
          <Tombol jenis="utama" onClick={() => void keluar()}>
            <LogOut size={16} /> Keluar
          </Tombol>
        </div>
      </Dialog>
      {p.user.perluPersetujuan && (
        <Pemberitahuan
          setuju={async () => {
            await api('POST', '/api/auth/notice-ack');
            await p.muatUlang();
          }}
        />
      )}
      <GantiSandi buka={sandi} tutup={() => setSandi(false)} />
    </div>
  );
}
