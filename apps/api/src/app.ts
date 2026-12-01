import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express, { type Router } from 'express';
import { APP_TZ, hariIni } from '@vorait/shared';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { penanganGalat, tidakDitemukan } from './http/errors.js';
import { ruteAuth } from './auth/rute.js';
import { ruteMvp } from './mvp/rute.js';
import { batasLaju } from './http/rateLimit.js';
import { headerKeamanan, logAkses } from './http/security.js';
import { cekCsrf, muatSesi, type OpsiSesi } from './http/session.js';

function bacaVersi(): string {
  try {
    return readFileSync(new URL('../../../VERSION', import.meta.url), 'utf8').trim();
  } catch {
    return 'dev';
  }
}

export interface OpsiApp {
  config: Config;
  db: Db;
  /** Rute tambahan (dipakai T-010+ dan uji). Dipasang di belakang sesi + CSRF. */
  rute?: Router[];
}

export function buatApp({ config, db, rute = [] }: OpsiApp) {
  const https = Boolean(config.TLS_CERT);
  const opsiSesi: OpsiSesi = { https, ttlJam: config.SESSION_TTL_JAM, idleMenit: config.SESSION_IDLE_MENIT };
  const versi = bacaVersi();
  const lajuUmum = batasLaju(config.RATE_LIMIT_PER_MENIT);
  // batas khusus login per IP (lapis tambahan di atas kunci akun FR-3; menahan tebak sandi ke banyak akun)
  const lajuLogin = batasLaju(config.LOGIN_LIMIT_PER_MENIT);
  const bersihUmum = lajuUmum.bersihkan;
  const laju = Object.assign(lajuUmum, {
    bersihkan: () => {
      bersihUmum();
      lajuLogin.bersihkan();
    },
  });

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false); // IP asli dari proxy Incus mode NAT
  app.use(logAkses);
  app.use(headerKeamanan(https));
  app.use(laju);
  app.use(express.json({ limit: '1mb' }));
  app.use(muatSesi(db, opsiSesi));
  app.use(cekCsrf(config.PUBLIC_ORIGIN));

  app.get('/api/health', async (_req, res) => {
    let dbOk = false;
    try {
      await db.query('SELECT 1');
      dbOk = true;
    } catch {
      dbOk = false;
    }
    res.status(dbOk ? 200 : 503).json({
      ok: dbOk,
      app: 'Kegiatan Tim IT Vora',
      versi,
      tz: APP_TZ,
      hariIni: hariIni(),
      db: dbOk ? 'ok' : 'gagal',
    });
  });

  app.use(ruteAuth(db, opsiSesi, lajuLogin));
  for (const r of rute) app.use(r);
  app.use(ruteMvp(db));
  app.use('/api', tidakDitemukan);

  // Web statis (apps/web/dist) dari asal yang sama: tanpa CORS, cookie __Host- berlaku.
  const web = fileURLToPath(new URL('../../web/dist/', import.meta.url));
  if (existsSync(`${web}index.html`)) {
    app.use(
      '/static',
      express.static(`${web}static`, { immutable: true, maxAge: '365d', index: false, fallthrough: false }),
    );
    const indexHtml = readFileSync(`${web}index.html`);
    app.get(/^\/(?!api\/|static\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.type('html').send(indexHtml);
    });
  }
  app.use(tidakDitemukan);
  app.use(penanganGalat);
  return { app, opsiSesi, laju };
}
