import { useEffect, useRef, type ReactNode } from 'react';

/** Dialog modal memakai <dialog> asli (fokus terkunci, Esc menutup). */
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
      className={`w-full ${p.lebar ?? 'max-w-lg'} rounded-lg p-0 shadow-xl backdrop:bg-slate-900/50`}
    >
      {p.buka && (
        <div>
          <div className="flex items-center justify-between rounded-t-lg bg-navy-800 px-4 py-2 text-white">
            <h2 className="font-semibold">{p.judul}</h2>
            {!p.wajib && (
              <button
                type="button"
                onClick={p.tutup}
                className="px-2 text-xl leading-none"
                aria-label="Tutup"
              >
                ×
              </button>
            )}
          </div>
          <div className="max-h-[80vh] overflow-y-auto p-4">{p.children}</div>
        </div>
      )}
    </dialog>
  );
}

export function Isian(p: { label: string; children: ReactNode; galat?: string | undefined; lebar?: string }) {
  return (
    <label className={`mb-3 block ${p.lebar ?? ''}`}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{p.label}</span>
      {p.children}
      {p.galat && <span className="mt-1 block text-sm text-maroon-700">{p.galat}</span>}
    </label>
  );
}

const dasarInput =
  'rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-700';
export const kelasInput = `w-full ${dasarInput}`;
export const kelasInputPendek = `w-auto ${dasarInput}`;

export function Tombol(p: {
  children: ReactNode;
  onClick?: () => void;
  jenis?: 'utama' | 'biasa' | 'bahaya';
  type?: 'button' | 'submit';
  disabled?: boolean;
  kecil?: boolean;
}) {
  const warna =
    p.jenis === 'utama'
      ? 'bg-navy-800 text-white hover:bg-navy-700'
      : p.jenis === 'bahaya'
        ? 'bg-maroon-700 text-white hover:bg-red-800'
        : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100';
  return (
    <button
      type={p.type ?? 'button'}
      onClick={p.onClick}
      disabled={p.disabled}
      className={`rounded ${p.kecil ? 'px-2 py-0.5 text-xs' : 'px-3 py-1.5 text-sm'} font-medium ${warna} disabled:opacity-50`}
    >
      {p.children}
    </button>
  );
}

export function Pesan(p: { teks: string | null; jenis?: 'galat' | 'ok' }) {
  if (!p.teks) return null;
  return (
    <div
      role={p.jenis === 'ok' ? 'status' : 'alert'}
      className={`mb-3 rounded border px-3 py-2 text-sm ${
        p.jenis === 'ok'
          ? 'border-lime-600 bg-lime-50 text-lime-900'
          : 'border-red-300 bg-maroon-100 text-maroon-700'
      }`}
    >
      {p.teks}
    </div>
  );
}

/** Kelas warna dari token warna data (kategori/status). Daftar tetap agar Tailwind menyertakan kelasnya. */
const WARNA: Record<string, string> = {
  navy: 'bg-blue-100 text-blue-900 border-blue-300',
  cyan: 'bg-cyan-100 text-cyan-900 border-cyan-300',
  maroon: 'bg-red-100 text-red-900 border-red-300',
  purple: 'bg-purple-100 text-purple-900 border-purple-300',
  lime: 'bg-lime-100 text-lime-900 border-lime-400',
  amber: 'bg-amber-100 text-amber-900 border-amber-300',
  slate: 'bg-slate-200 text-slate-800 border-slate-300',
};
export const kelasWarna = (w: string | null | undefined) => WARNA[w ?? 'slate'] ?? WARNA['slate'];

export function Lencana(p: { teks: string; warna?: string | null | undefined }) {
  return (
    <span className={`inline-block rounded border px-1.5 text-xs ${kelasWarna(p.warna)}`}>{p.teks}</span>
  );
}
