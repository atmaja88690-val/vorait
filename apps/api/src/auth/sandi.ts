import { Algorithm, hash, verify } from '@node-rs/argon2';

/**
 * Hash sandi argon2id (FR-1). Parameter OWASP: m = 19 MiB, t = 2, p = 1.
 * Diuji di server 30 Nov 2026 (vora-step12a): hash ±25 ms, verifikasi ±18 ms.
 * Format PHC ($argon2id$v=19$...) — bisa diverifikasi pustaka lain (hash-wasm) bila kelak diganti.
 */
const OPSI = { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const SANDI_MIN = 12;
export const SANDI_MAKS = 128;

export const buatHash = (sandi: string): Promise<string> => hash(sandi, OPSI);

/**
 * Hash pengganti untuk email yang tidak ada / akun nonaktif: verifikasi tetap dijalankan
 * agar waktu jawaban tidak membedakan "email tidak terdaftar" dari "sandi salah".
 */
let HASH_PALSU: Promise<string> | null = null;
const hashPalsu = () => (HASH_PALSU ??= hash('vora-sandi-pengganti-tidak-dipakai', OPSI));

export async function cocokSandi(hashTersimpan: string | null, sandi: string): Promise<boolean> {
  if (!hashTersimpan || !hashTersimpan.startsWith('$argon2')) {
    await verify(await hashPalsu(), sandi).catch(() => false);
    return false;
  }
  try {
    return await verify(hashTersimpan, sandi);
  } catch {
    return false;
  }
}

/** Kebijakan sandi (keputusan teknis T-010, mengikuti NIST SP 800-63B: panjang, bukan aturan komposisi). */
export function cekKebijakanSandi(sandi: string, email?: string): string | null {
  if (sandi.length < SANDI_MIN) return `Kata sandi minimal ${SANDI_MIN} karakter`;
  if (sandi.length > SANDI_MAKS) return `Kata sandi maksimal ${SANDI_MAKS} karakter`;
  if (sandi.trim() !== sandi) return 'Kata sandi tidak boleh diawali atau diakhiri spasi';
  if (new Set(sandi).size < 4) return 'Kata sandi terlalu seragam';
  const lokal = (email ?? '').split('@')[0] ?? '';
  if (lokal.length >= 3 && sandi.toLowerCase().includes(lokal.toLowerCase()))
    return 'Kata sandi tidak boleh memuat nama email';
  return null;
}
