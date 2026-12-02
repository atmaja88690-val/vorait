import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, pasangCsrf, pesanGalat, saatSesiHabis, type Pengguna } from './api';
import { Dialog, Isian, kelasInput, LABEL_TEMA, Pesan, Tombol, useTema } from './ui';
import { Shell } from './Shell';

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
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-4">
      <div className="text-center">
        <h1 className="text-3xl font-extrabold tracking-tight">Kegiatan Tim IT Vora</h1>
        <p className="text-redup">Kalender · Standup · Proyek & Papan</p>
      </div>
      <form onSubmit={kirim} className="panel w-full max-w-sm">
        <h2 className="mb-4 text-lg font-extrabold">Masuk</h2>
        <div>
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
      <TombolTema />
    </div>
  );
}

/** FR-62: pemberitahuan tertulis tentang data yang dipantau; persetujuan baca dicatat sekali. */
export function Pemberitahuan(p: { setuju: () => Promise<void> }) {
  const [galat, setGalat] = useState<string | null>(null);
  return (
    <Dialog judul="Pemberitahuan pemantauan" buka wajib tutup={() => undefined}>
      <Pesan teks={galat} />
      <div className="space-y-2 text-sm">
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

export function GantiSandi(p: { buka: boolean; tutup: () => void }) {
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

function TombolTema() {
  const [t, ganti] = useTema();
  return (
    <button type="button" className="text-sm text-redup underline-offset-2 hover:underline" onClick={ganti}>
      {LABEL_TEMA[t]} (ketuk untuk mengganti)
    </button>
  );
}
