import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

/** Dialog modal memakai <dialog> asli (fokus terkunci, Esc menutup kecuali `wajib`). */
export function Dialog(p: {
  judul: string;
  buka: boolean;
  tutup: () => void;
  children: ReactNode;
  lebar?: string;
  wajib?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (p.buka && !d.open) d.showModal();
    if (!p.buka && d.open) d.close();
  }, [p.buka]);
  return (
    <dialog
      ref={ref}
      onClose={p.tutup}
      onCancel={(e) => {
        if (p.wajib) e.preventDefault();
      }}
      className={`max-md:m-0 max-md:h-[100dvh] max-md:max-h-[100dvh] max-md:w-screen max-md:max-w-none w-full ${p.lebar ?? 'md:max-w-lg'} border border-tepi/50 bg-panel p-0 text-teks shadow-[6px_6px_0_0_rgb(var(--c-tepi))] backdrop:bg-black/50 max-md:border-0 max-md:shadow-none`}
    >
      {p.buka && (
        <div>
          <div className="aman-atas sticky top-0 z-10 flex items-center justify-between border-b-2 border-garis bg-panel px-5 py-3">
            <h2 className="text-lg font-extrabold">{p.judul}</h2>
            {!p.wajib && (
              <button
                type="button"
                onClick={p.tutup}
                className="px-2 text-2xl leading-none text-redup hover:text-teks"
                aria-label="Tutup"
              >
                ×
              </button>
            )}
          </div>
          <div className="aman-bawah overflow-y-auto p-5 md:max-h-[80vh]">{p.children}</div>
        </div>
      )}
    </dialog>
  );
}

export function Isian(p: { label: string; children: ReactNode; galat?: string | undefined; lebar?: string }) {
  return (
    <label className={`mb-3 block ${p.lebar ?? ''}`}>
      <span className="mb-1 block text-sm font-bold">{p.label}</span>
      {p.children}
      {p.galat && <span className="mt-1 block text-sm text-red-600 dark:text-red-400">{p.galat}</span>}
    </label>
  );
}

export const kelasInput = 'masukan w-full';
export const kelasInputPendek = 'masukan w-auto';

export function Tombol(p: {
  children: ReactNode;
  onClick?: () => void;
  jenis?: 'utama' | 'biasa' | 'bahaya';
  type?: 'button' | 'submit';
  disabled?: boolean;
  kecil?: boolean;
  judul?: string;
}) {
  const j = p.jenis === 'utama' ? 'tombol-utama' : p.jenis === 'bahaya' ? 'tombol-bahaya' : '';
  return (
    <button
      type={p.type ?? 'button'}
      onClick={p.onClick}
      disabled={p.disabled}
      title={p.judul}
      className={`tombol ${j} ${p.kecil ? 'tombol-kecil' : ''}`}
    >
      {p.children}
    </button>
  );
}

export function Pesan(p: { teks: string | null; jenis?: 'galat' | 'ok' | 'info' }) {
  if (!p.teks) return null;
  const w =
    p.jenis === 'ok'
      ? 'border-lime-600 bg-lime-50 text-lime-900 dark:border-lime-700 dark:bg-lime-950/50 dark:text-lime-200'
      : p.jenis === 'info'
        ? 'border-amber-500 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200'
        : 'border-red-400 bg-red-50 text-red-800 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200';
  return (
    <div role={p.jenis === 'ok' ? 'status' : 'alert'} className={`mb-4 border-l-4 px-4 py-2.5 text-sm ${w}`}>
      {p.teks}
    </div>
  );
}

/** Warna data (kategori/status) — daftar tetap agar Tailwind menyertakan kelasnya; tiap warna punya varian gelap. */
const WARNA: Record<string, string> = {
  navy: 'bg-blue-50 text-blue-900 border-blue-400 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-700',
  cyan: 'bg-cyan-50 text-cyan-900 border-cyan-500 dark:bg-cyan-950/60 dark:text-cyan-200 dark:border-cyan-700',
  maroon: 'bg-red-50 text-red-900 border-red-400 dark:bg-red-950/60 dark:text-red-200 dark:border-red-800',
  purple:
    'bg-purple-50 text-purple-900 border-purple-400 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-700',
  lime: 'bg-lime-50 text-lime-900 border-lime-600 dark:bg-lime-950/60 dark:text-lime-200 dark:border-lime-700',
  amber:
    'bg-amber-50 text-amber-900 border-amber-500 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700',
  slate:
    'bg-slate-100 text-slate-800 border-slate-400 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600',
};
export const kelasWarna = (w: string | null | undefined) => WARNA[w ?? 'slate'] ?? WARNA['slate'];

export function Lencana(p: { teks: string; warna?: string | null | undefined }) {
  return (
    <span className={`inline-block border px-2 py-0.5 text-xs font-bold ${kelasWarna(p.warna)}`}>
      {p.teks}
    </span>
  );
}

/** Bingkai halaman: judul besar + aksi di kanan (pola Nuraline). */
export function Halaman(p: { judul: ReactNode; aksi?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="judul-halaman">{p.judul}</h1>
        {p.aksi && <div className="ml-auto flex flex-wrap items-center gap-2">{p.aksi}</div>}
      </div>
      {p.children}
    </div>
  );
}

// ───────── tema: otomatis (ikut sistem HP/PC) · terang · gelap ─────────
export type Tema = 'otomatis' | 'terang' | 'gelap';
const KUNCI_TEMA = 'vora-tema';
const gelapSistem = () => matchMedia('(prefers-color-scheme: dark)').matches;
export function temaAwal(): Tema {
  try {
    const t = localStorage.getItem(KUNCI_TEMA);
    if (t === 'terang' || t === 'gelap' || t === 'otomatis') return t;
  } catch {
    /* penyimpanan diblokir */
  }
  return 'otomatis';
}
export function terapkanTema(t: Tema) {
  const gelap = t === 'gelap' || (t === 'otomatis' && gelapSistem());
  document.documentElement.classList.toggle('dark', gelap);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', gelap ? '#0c182e' : '#13294b');
}
const URUT: Tema[] = ['otomatis', 'terang', 'gelap'];
export const LABEL_TEMA: Record<Tema, string> = {
  otomatis: 'Tema: otomatis',
  terang: 'Tema: terang',
  gelap: 'Tema: gelap',
};
export function useTema(): [Tema, () => void] {
  const [t, setT] = useState<Tema>(temaAwal);
  useEffect(() => {
    terapkanTema(t);
    try {
      localStorage.setItem(KUNCI_TEMA, t);
    } catch {
      /* abaikan */
    }
    if (t !== 'otomatis') return;
    // ikut perubahan tema sistem secara langsung (mis. HP beralih ke mode gelap malam hari)
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const ubah = () => terapkanTema('otomatis');
    mq.addEventListener('change', ubah);
    return () => mq.removeEventListener('change', ubah);
  }, [t]);
  return [t, () => setT((x) => URUT[(URUT.indexOf(x) + 1) % URUT.length] ?? 'otomatis')];
}

/** true bila layar sempit (HP, < 768 px) — mengikuti putar layar/ubah ukuran jendela. */
export function useLayarKecil(): boolean {
  const q = '(max-width: 767px)';
  const [k, setK] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const ubah = () => setK(mq.matches);
    mq.addEventListener('change', ubah);
    return () => mq.removeEventListener('change', ubah);
  }, []);
  return k;
}

// ───────── muat ulang saat tab diaktifkan ─────────
/** Nilai ≥ 0 hanya untuk tab aktif; berubah setiap kali tab diaktifkan → halaman memuat ulang datanya. */
export const SegarKonteks = createContext(0);
export const useSegar = () => useContext(SegarKonteks);
