import type { ErrorRequestHandler, RequestHandler } from 'express';
import { KODE_GALAT, type BentukGalat, type KodeGalat } from '@vorait/shared';
import { log } from '../log.js';

export class GalatApi extends Error {
  constructor(
    readonly code: KodeGalat,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

/**
 * Pemetaan galat PostgreSQL → kode GridBuilder §6.
 * VR001 (tulis tanpa pelaku) adalah bug server, bukan kesalahan pengguna → 500.
 */
export function petakanGalatPg(e: unknown): GalatApi | null {
  const kode = (e as { code?: unknown }).code;
  if (typeof kode !== 'string' || !/^[0-9A-Z]{5}$/.test(kode)) return null;
  const pesan = (e as { message?: string }).message ?? '';
  switch (kode) {
    case '23505':
      return new GalatApi('CONFLICT', 'Data yang sama sudah ada');
    case '23503':
      return new GalatApi('BUSINESS_RULE', 'Data rujukan tidak ada atau masih dipakai');
    case '23514':
    case '23502':
    case '22P02':
    case '22007':
    case '22008':
      return new GalatApi('VALIDATION_FAILED', 'Isian tidak memenuhi aturan data');
    case 'VR002':
    case 'VR003':
    case 'VR004':
      return new GalatApi('BUSINESS_RULE', pesan);
    case '42501':
      return new GalatApi('FORBIDDEN', 'Tidak punya hak untuk tindakan ini');
    case '55P03':
      return new GalatApi('LOCK_TIMEOUT', 'Data sedang dipakai proses lain, coba lagi');
    case '57014':
      return new GalatApi('QUERY_TIMEOUT', 'Permintaan terlalu lama, coba lagi');
    default:
      return null;
  }
}

export function kirimGalat(res: Parameters<RequestHandler>[1], g: GalatApi): void {
  const badan: BentukGalat = {
    error: { code: g.code, message: g.message, ...(g.fields ? { fields: g.fields } : {}) },
  };
  res.status(KODE_GALAT[g.code]).json(badan);
}

export const tidakDitemukan: RequestHandler = (_req, res) => {
  kirimGalat(res, new GalatApi('NOT_FOUND', 'Rute tidak ditemukan'));
};

/** Penanganan galat terakhir: tidak pernah membocorkan stack/pesan internal ke klien. */
export const penanganGalat: ErrorRequestHandler = (err, req, res, _next) => {
  if (res.headersSent) return;
  if (err instanceof GalatApi) return kirimGalat(res, err);
  const tipe = (err as { type?: string }).type;
  if (tipe === 'entity.too.large')
    return kirimGalat(res, new GalatApi('PAYLOAD_TOO_LARGE', 'Badan permintaan melebihi 1 MB'));
  if (tipe === 'entity.parse.failed') return kirimGalat(res, new GalatApi('BAD_REQUEST', 'JSON tidak valid'));
  const pg = petakanGalatPg(err);
  if (pg) return kirimGalat(res, pg);
  log.error('galat tak terduga', {
    rid: res.locals['rid'],
    path: req.path,
    err: err instanceof Error ? err.message : String(err),
    code: (err as { code?: unknown }).code,
  });
  kirimGalat(res, new GalatApi('INTERNAL', 'Terjadi kesalahan di server'));
};
