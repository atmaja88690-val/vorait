/**
 * Membuat akun Administrator pertama (T-010). Dijalankan SEKALI di container app sebagai user vora:
 *   node apps/api/dist/cli/buatAdmin.js --email admin@vora.local --nama "Administrator"
 * Sandi diketik di terminal tanpa tampil (dua kali), tidak pernah lewat argumen/env/riwayat shell.
 * Konfigurasi DB dibaca dari /etc/vora-kegiatan/mon-api.env (atau --env <berkas>).
 * Menolak bila email sudah ada. Tercatat di audit.data_changes (op I, tanpa hash).
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { buatHash, cekKebijakanSandi } from '../auth/sandi.js';
import { bacaConfig } from '../config.js';
import { buatPool } from '../db.js';

function bacaEnv(berkas: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const baris of readFileSync(berkas, 'utf8').split('\n')) {
    const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(baris);
    if (m && m[1]) env[m[1]] = (m[2] ?? '').replace(/^"(.*)"$/, '$1');
  }
  return env;
}

/** Baca satu baris dari TTY tanpa gema. */
function bacaRahasia(tanya: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY)
    throw new Error('Harus dijalankan di terminal interaktif (TTY) — sandi tidak boleh dipipa');
  return new Promise((selesai, gagal) => {
    let isi = '';
    stdout.write(tanya);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const tutup = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', saatData);
      stdout.write('\n');
    };
    const saatData = (potong: string) => {
      for (const ch of potong) {
        if (ch === '\r' || ch === '\n') {
          tutup();
          return selesai(isi);
        }
        if (ch === '\u0003') {
          tutup();
          return gagal(new Error('Dibatalkan'));
        }
        if (ch === '\u007f' || ch === '\b') isi = isi.slice(0, -1);
        else if (ch >= ' ') isi += ch;
      }
    };
    stdin.on('data', saatData);
  });
}

const tulis = (t: string) => process.stdout.write(`${t}\n`);

async function utama(): Promise<void> {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      nama: { type: 'string', default: 'Administrator' },
      env: { type: 'string', default: '/etc/vora-kegiatan/mon-api.env' },
    },
  });
  const email = z.string().trim().toLowerCase().email().max(254).parse(values.email);
  const nama = z.string().trim().min(1).max(120).parse(values.nama);
  const config = bacaConfig(bacaEnv(values.env ?? ''));
  const db = buatPool({ ...config, PG_POOL_MAX: 1 });
  try {
    const ada = await db.query('SELECT 1 FROM auth.users WHERE email = $1', [email]);
    if (ada.rowCount) throw new Error(`Email ${email} sudah terdaftar — tidak ada yang diubah`);
    tulis(`Membuat Administrator: ${email} (${nama})`);
    tulis('Syarat sandi: minimal 12 karakter, tidak memuat nama email. Ketikan tidak tampil.');
    let sandi = '';
    for (let coba = 1; ; coba++) {
      sandi = await bacaRahasia('Kata sandi       : ');
      const pesan = cekKebijakanSandi(sandi, email);
      const ulang = pesan ? '' : await bacaRahasia('Ulangi kata sandi: ');
      if (!pesan && ulang === sandi) break;
      tulis(pesan ?? 'Kedua ketikan tidak sama.');
      if (coba >= 3) throw new Error('Tiga kali gagal — dibatalkan, tidak ada yang diubah');
    }
    const hash = await buatHash(sandi);
    const c = await db.connect();
    try {
      await c.query('BEGIN');
      const r = await c.query<{ id: string }>(
        `INSERT INTO auth.users(email, display_name, password_hash, is_framework_admin)
         VALUES ($1, $2, $3, true) RETURNING id`,
        [email, nama, hash],
      );
      const id = r.rows[0]?.id;
      await c.query(
        `INSERT INTO audit.data_changes(actor_id, table_name, row_id, op, new_data, changed)
         VALUES (NULL, 'auth.users', $1, 'I', $2, $3)`,
        [
          id,
          { email, display_name: nama, is_framework_admin: true, sumber: 'cli_buat_admin' },
          ['email', 'display_name', 'is_framework_admin', 'password_hash'],
        ],
      );
      await c.query('COMMIT');
      tulis(`HASIL OK Administrator dibuat: id=${id} email=${email}`);
    } catch (e) {
      await c.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      c.release();
    }
  } finally {
    await db.end();
  }
}

utama().catch((e: unknown) => {
  console.error(`HASIL GAGAL ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
