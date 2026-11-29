import type { RequestHandler } from 'express';
import { GalatApi } from './errors.js';

/**
 * Batas laju per IP, jendela tetap 60 detik, di memori (satu proses API).
 * IP asli klien terlihat karena proxy Incus mode NAT (tanpa "trust proxy").
 */
export function batasLaju(
  perMenit: number,
  sekarang: () => number = Date.now,
): RequestHandler & { bersihkan: () => void } {
  const jendela = new Map<string, { mulai: number; n: number }>();
  const mw: RequestHandler = (req, res, next) => {
    const ip = req.ip ?? 'tanpa-ip';
    const t = sekarang();
    let w = jendela.get(ip);
    if (!w || t - w.mulai >= 60_000) {
      w = { mulai: t, n: 0 };
      jendela.set(ip, w);
    }
    w.n += 1;
    if (w.n > perMenit) {
      res.setHeader('Retry-After', String(Math.ceil((w.mulai + 60_000 - t) / 1000)));
      next(new GalatApi('RATE_LIMITED', 'Terlalu banyak permintaan, coba lagi sebentar lagi'));
      return;
    }
    next();
  };
  const bersihkan = () => {
    const t = sekarang();
    for (const [k, w] of jendela) if (t - w.mulai >= 60_000) jendela.delete(k);
  };
  return Object.assign(mw, { bersihkan });
}
