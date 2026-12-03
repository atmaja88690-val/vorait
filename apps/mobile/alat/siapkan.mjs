// Menyiapkan www/offline.html dari templat dengan alamat server (alamat tidak ditampilkan di layar).
import { readFileSync, writeFileSync } from 'node:fs';
const akar = new URL('../', import.meta.url);
let u = process.env.VORA_SERVER_URL?.trim();
if (!u) {
  try {
    u = readFileSync(new URL('server-url.local', akar), 'utf8').trim();
  } catch {
    /* tidak ada */
  }
}
if (!u || !/^https:\/\/[^/\s]+\/?$/.test(u)) {
  process.stderr.write('GAGAL: isi apps/mobile/server-url.local dengan alamat https://… server (satu baris).\n');
  process.exit(1);
}
u = u.replace(/\/$/, '');
const t = readFileSync(new URL('www/offline.template.html', akar), 'utf8');
writeFileSync(new URL('www/offline.html', akar), t.replaceAll('__VORA_SERVER_URL__', u));
process.stdout.write('OK www/offline.html disiapkan\n');
