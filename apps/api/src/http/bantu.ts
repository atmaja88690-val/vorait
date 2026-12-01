import type express from 'express';
import type { z } from 'zod';
import { GalatApi } from './errors.js';
import { ambilSesi, type Sesi } from './session.js';

/** Validasi badan/kueri dengan zod → 422 VALIDATION_FAILED berisi isian yang salah. */
export function urai<T>(skema: z.ZodType<T>, data: unknown): T {
  const h = skema.safeParse(data ?? {});
  if (h.success) return h.data;
  const fields: Record<string, string> = {};
  for (const i of h.error.issues) fields[i.path.join('.') || '_'] ??= i.message || 'Isian tidak valid';
  throw new GalatApi('VALIDATION_FAILED', 'Isian tidak valid', fields);
}

export function sesiWajib(res: express.Response): Sesi {
  const s = ambilSesi(res);
  if (!s) throw new GalatApi('UNAUTHENTICATED', 'Silakan masuk terlebih dahulu');
  return s;
}

export function adminWajib(res: express.Response): Sesi {
  const s = sesiWajib(res);
  if (s.ktx.role !== 'admin') throw new GalatApi('FORBIDDEN', 'Hanya Administrator');
  return s;
}

export const bungkus =
  (fn: (req: express.Request, res: express.Response) => Promise<void>): express.RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };
