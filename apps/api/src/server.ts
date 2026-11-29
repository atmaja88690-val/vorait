import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { buatApp } from './app.js';
import { bacaConfig } from './config.js';
import { buatPool } from './db.js';
import { bersihkanSesi } from './http/session.js';
import { log, setLevel } from './log.js';

const config = bacaConfig();
setLevel(config.LOG_LEVEL);
const db = buatPool(config);
db.on('error', (e) => log.error('pool pg', { err: e.message }));
const { app, laju } = buatApp({ config, db });

const server = config.TLS_CERT
  ? https.createServer(
      { cert: readFileSync(config.TLS_CERT), key: readFileSync(config.TLS_KEY), minVersion: 'TLSv1.2' },
      app,
    )
  : http.createServer(app);
server.headersTimeout = 20_000;
server.requestTimeout = 60_000;

server.listen(config.PORT, config.HOST, () => {
  log.info('mendengarkan', {
    host: config.HOST,
    port: config.PORT,
    tls: Boolean(config.TLS_CERT),
    pid: process.pid,
  });
});

const t1 = setInterval(() => laju.bersihkan(), 60_000);
const t2 = setInterval(() => {
  bersihkanSesi(db)
    .then((n) => n && log.info('sesi kedaluwarsa dihapus', { n }))
    .catch((e: Error) => log.warn('bersihkan sesi gagal', { err: e.message }));
}, 3_600_000);
t1.unref();
t2.unref();

function berhenti(sinyal: string): void {
  log.info('berhenti', { sinyal });
  server.close(() => {
    db.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => berhenti('SIGTERM'));
process.on('SIGINT', () => berhenti('SIGINT'));
