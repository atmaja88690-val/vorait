import { readFileSync } from 'node:fs';
import { z } from 'zod';

/**
 * Konfigurasi dari env (berkas /etc/vora-kegiatan/mon-api.env di server — tanpa rahasia).
 * Rahasia (sandi DB) dibaca dari berkas yang ditunjuk PG_PASSWORD_FILE, bukan dari env.
 */
const Skema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5926),
  /** Asal publik untuk cek header Origin, mis. https://kegiatan-it.duckdns.org:5926 */
  PUBLIC_ORIGIN: z.string().url(),
  /** asal tambahan yang diizinkan (dipisah koma), mis. alamat Tailscale Funnel untuk HP di luar kantor */
  PUBLIC_ORIGIN_EXTRA: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().url().startsWith('https://'))),
  /** Kosong = HTTP polos (hanya untuk uji lokal); produksi wajib berisi. */
  TLS_CERT: z.string().default(''),
  TLS_KEY: z.string().default(''),
  PG_HOST: z.string().default('10.102.0.10'),
  PG_PORT: z.coerce.number().int().default(5432),
  PG_DATABASE: z.string().default('vora_kegiatan'),
  PG_USER: z.string().default('mon_app'),
  PG_PASSWORD_FILE: z.string().default(''),
  PG_POOL_MAX: z.coerce.number().int().min(1).max(40).default(10),
  SESSION_TTL_JAM: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 30)
    .default(12),
  SESSION_IDLE_MENIT: z.coerce
    .number()
    .int()
    .min(5)
    .max(24 * 60)
    .default(120),
  RATE_LIMIT_PER_MENIT: z.coerce.number().int().min(10).max(10_000).default(600),
  LOGIN_LIMIT_PER_MENIT: z.coerce.number().int().min(3).max(600).default(20),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type Config = z.infer<typeof Skema> & { PG_PASSWORD: string };

/** Gagal tertutup: env tidak valid / sandi tidak terbaca = proses berhenti dengan pesan jelas. */
export function bacaConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const hasil = Skema.safeParse(env);
  if (!hasil.success) {
    throw new Error(`Konfigurasi tidak valid: ${hasil.error.issues.map((i) => i.path.join('.')).join(', ')}`);
  }
  const c = hasil.data;
  if (c.NODE_ENV === 'production' && (!c.TLS_CERT || !c.TLS_KEY)) {
    throw new Error('Konfigurasi tidak valid: produksi wajib TLS_CERT dan TLS_KEY');
  }
  const PG_PASSWORD = c.PG_PASSWORD_FILE
    ? readFileSync(c.PG_PASSWORD_FILE, 'utf8').trim()
    : (env['PGPASSWORD'] ?? '');
  return { ...c, PG_PASSWORD };
}
