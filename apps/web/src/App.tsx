import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, pasangCsrf, pesanGalat, saatSesiHabis, type Pengguna, type Ref } from './api';
import { Dialog, Isian, kelasInput, Pesan, Tombol } from './ui';
import { Beranda } from './halaman/Beranda';
import { Kalender } from './halaman/Kalender';
import { Standup } from './halaman/Standup';
import { Proyek } from './halaman/Proyek';
import { Admin } from './halaman/Admin';

type Halaman = 'beranda' | 'kalender' | 'standup' | 'proyek' | 'admin';

export function App() {
  const [user, setUser] = useState<Pengguna | null | undefined>(undefined);

  const muat = useCallback(async () => {
    try {
      const r = await api<{ user: Pengguna; csrf: string }>('GET', '/api/auth/me');
      pasangCsrf(r.csrf);
      setUser(r.user);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    saatSesiHabis(() => setUser(null));
    void muat();
  }, [muat]);

  if (user === undefined) return <div className="p-8 text-slate-500">Memuat…</div>;
  if (user === null) return <Login masuk={(u) => setUser(u)} />;
  return <Shell user={user} setUser={setUser} muatUlang={muat} />;
}

function Login(p: { masuk: (u: Pengguna) => void }) {
  const [email, setEmail] = useState('');
  const [sandi, setSandi] = useState('');
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const kirim = async (e: FormEvent) => {
    e.preventDefault();
    setSibuk(true);
    setGalat(null);
    try {
      const r = await api<{ user: Pengguna; csrf: string }>('POST', '/api/auth/login', { email, sandi });
      pasangCsrf(r.csrf);
      p.masuk(r.user);
    } catch (x) {
      setGalat(pesanGalat(x));
    } finally {
      setSibuk(false);
    }
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <form onSubmit={kirim} className="w-full max-w-sm rounded-lg bg-white shadow">
        <div className="rounded-t-lg bg-navy-800 px-5 py-4 text-white">
          <h1 className="text-lg font-bold">Kegiatan Tim IT Vora</h1>
          <p className="text-sm text-white/70">Masuk untuk melanjutkan</p>
        </div>
        <div className="p-5">
          <Pesan teks={galat} />
          <Isian label="Email">
            <input
              className={kelasInput}
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Isian>
          <Isian label="Kata sandi">
            <input
              className={kelasInput}
              type="password"
              autoComplete="current-password"
              required
              value={sandi}
              onChange={(e) => setSandi(e.target.value)}
            />
          </Isian>
          <Tombol type="submit" jenis="utama" disabled={sibuk}>
            {sibuk ? 'Memeriksa…' : 'Masuk'}
          </Tombol>
        </div>
      </form>
    </div>
  );
}

/** FR-62: pemberitahuan tertulis tentang data yang dipantau; persetujuan baca dicatat sekali. */
function Pemberitahuan(p: { setuju: () => Promise<void> }) {
  const [galat, setGalat] = useState<string | null>(null);
  return (
    <Dialog judul="Pemberitahuan pemantauan" buka wajib tutup={() => undefined}>
      <Pesan teks={galat} />
      <div className="space-y-2 text-sm text-slate-700">
        <p>Aplikasi ini mencatat data kerja berikut untuk keperluan koordinasi Tim IT:</p>
        <ul className="list-disc pl-5">
          <li>kegiatan di kalender, standup harian (kemarin, hari ini, hambatan), dan item kerja proyek;</li>
          <li>waktu terakhir Anda aktif di aplikasi dan alamat IP saat masuk;</li>
          <li>riwayat perubahan data (siapa, kapan, apa yang berubah) di log audit.</li>
        </ul>
        <p>
          Tidak ada skor atau peringkat kinerja otomatis. Standup Anda hanya terlihat oleh Anda dan
          Administrator; kegiatan kalender terlihat oleh rekan (baca-saja).
        </p>
      </div>
      <div className="mt-4 text-right">
        <Tombol
          jenis="utama"
          onClick={() => {
            p.setuju().catch((e: unknown) => setGalat(pesanGalat(e)));
          }}
        >
          Saya sudah membaca
        </Tombol>
      </div>
    </Dialog>
  );
}

function GantiSandi(p: { buka: boolean; tutup: () => void }) {
  const [lama, setLama] = useState('');
  const [baru, setBaru] = useState('');
  const [ulang, setUlang] = useState('');
  const [galat, setGalat] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const kirim = async (e: FormEvent) => {
    e.preventDefault();
    setGalat(null);
    if (baru !== ulang) return setGalat('Ulangan sandi baru tidak sama');
    try {
      await api('POST', '/api/auth/change-password', { sandiLama: lama, sandiBaru: baru });
      setOk('Kata sandi diganti. Sesi di perangkat lain sudah diputus.');
      setLama('');
      setBaru('');
      setUlang('');
    } catch (x) {
      setGalat(pesanGalat(x));
    }
  };
  return (
    <Dialog
      judul="Ganti kata sandi"
      buka={p.buka}
      tutup={() => {
        setOk(null);
        setGalat(null);
        p.tutup();
      }}
    >
      <form onSubmit={kirim}>
        <Pesan teks={galat} />
        <Pesan teks={ok} jenis="ok" />
        <Isian label="Kata sandi lama">
          <input
            className={kelasInput}
            type="password"
            autoComplete="current-password"
            required
            value={lama}
            onChange={(e) => setLama(e.target.value)}
          />
        </Isian>
        <Isian label="Kata sandi baru (minimal 12 karakter, tanpa nama email)">
          <input
            className={kelasInput}
            type="password"
            autoComplete="new-password"
            required
            value={baru}
            onChange={(e) => setBaru(e.target.value)}
          />
        </Isian>
        <Isian label="Ulangi kata sandi baru">
          <input
            className={kelasInput}
            type="password"
            autoComplete="new-password"
            required
            value={ulang}
            onChange={(e) => setUlang(e.target.value)}
          />
        </Isian>
        <Tombol type="submit" jenis="utama">
          Simpan
        </Tombol>
      </form>
    </Dialog>
  );
}

function Shell(p: { user: Pengguna; setUser: (u: Pengguna | null) => void; muatUlang: () => Promise<void> }) {
  const [hal, setHal] = useState<Halaman>(() => (location.hash.slice(1) as Halaman) || 'beranda');
  const [ref, setRef] = useState<Ref | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [sandi, setSandi] = useState(false);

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
    location.hash = hal;
  }, [hal]);

  const keluar = async () => {
    await api('POST', '/api/auth/logout').catch(() => undefined);
    p.setUser(null);
  };
  const menu: [Halaman, string][] = [
    ['beranda', 'Beranda'],
    ['kalender', 'Kalender'],
    ['standup', 'Standup'],
    ['proyek', 'Proyek & Papan'],
  ];
  if (p.user.peran === 'admin') menu.push(['admin', 'Karyawan & Tim']);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-navy-800 px-4 py-2 text-white">
        <span className="font-bold">Kegiatan Tim IT Vora</span>
        <nav className="flex flex-wrap gap-1">
          {menu.map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setHal(k)}
              className={`rounded px-3 py-1 text-sm ${hal === k ? 'bg-white text-navy-800' : 'hover:bg-white/10'}`}
            >
              {l}
            </button>
          ))}
        </nav>
        <span className="ml-auto text-sm text-white/80">
          {p.user.nama}
          {p.user.peran === 'admin' ? ' · Administrator' : ''}
        </span>
        <button
          type="button"
          className="text-sm underline-offset-2 hover:underline"
          onClick={() => setSandi(true)}
        >
          Ganti sandi
        </button>
        <button
          type="button"
          className="text-sm underline-offset-2 hover:underline"
          onClick={() => void keluar()}
        >
          Keluar
        </button>
      </header>
      <main className="mx-auto max-w-[1400px] p-4">
        <Pesan teks={galat} />
        {!p.user.employeeId && (
          <Pesan
            teks={
              p.user.peran === 'admin'
                ? 'Akun Anda belum terhubung ke data karyawan. Buka "Karyawan & Tim" → Tambah karyawan dengan email Anda untuk bisa mengisi standup dan kegiatan sendiri.'
                : 'Akun Anda belum terhubung ke data karyawan — hubungi Administrator.'
            }
          />
        )}
        {ref &&
          (hal === 'beranda' ? (
            <Beranda ref_={ref} buka={setHal} />
          ) : hal === 'kalender' ? (
            <Kalender ref_={ref} />
          ) : hal === 'standup' ? (
            <Standup ref_={ref} />
          ) : hal === 'proyek' ? (
            <Proyek ref_={ref} muatRef={muatRef} />
          ) : (
            <Admin
              muatRef={async () => {
                await muatRef();
                await p.muatUlang();
              }}
            />
          ))}
      </main>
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
