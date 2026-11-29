import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { log } from '../log.js';

/** Header keamanan (Design §9). CSP tanpa 'unsafe-inline' untuk skrip. */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function headerKeamanan(https: boolean): RequestHandler {
  return (_req, res, next) => {
    res.setHeader('Content-Security-Policy', CSP);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (https) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    next();
  };
}

/** ID permintaan + log akses satu baris JSON. Tidak mencatat badan, cookie, atau header rahasia. */
export const logAkses: RequestHandler = (req, res, next) => {
  const rid = randomUUID();
  const mulai = process.hrtime.bigint();
  res.locals['rid'] = rid;
  res.setHeader('X-Request-Id', rid);
  res.on('finish', () => {
    log.info('akses', {
      rid,
      ip: req.ip,
      m: req.method,
      p: req.path,
      s: res.statusCode,
      ms: Number((process.hrtime.bigint() - mulai) / 1_000_000n),
      u: res.locals['userId'],
    });
  });
  next();
};
