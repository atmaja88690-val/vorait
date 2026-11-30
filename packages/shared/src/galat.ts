/**
 * Kode galat seragam (PRD GridBuilder §6) + kode lapisan HTTP (T-009).
 * Bentuk badan: `{ error: { code, message, fields? } }`.
 */
export const KODE_GALAT = {
  VALIDATION_FAILED: 422,
  BUSINESS_RULE: 422,
  CONFLICT: 409,
  VERSION_CONFLICT: 412,
  VERSION_REQUIRED: 428,
  NOT_FOUND: 404,
  LOCK_TIMEOUT: 423,
  QUERY_TIMEOUT: 503,
  // lapisan HTTP
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  CSRF_FAILED: 403,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  RATE_LIMITED: 429,
  ACCOUNT_LOCKED: 423,
  INTERNAL: 500,
} as const;

export type KodeGalat = keyof typeof KODE_GALAT;

export interface BentukGalat {
  error: { code: KodeGalat; message: string; fields?: Record<string, string> };
}
