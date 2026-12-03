import { readFileSync } from 'node:fs';
import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Alamat server TIDAK disimpan di repo (repo publik). Diambil dari:
 *   1) variabel lingkungan VORA_SERVER_URL, atau
 *   2) berkas server-url.local (satu baris, diabaikan git) di folder apps/mobile.
 * Alamat tidak tampil di aplikasi (WebView tanpa bilah alamat; halaman galat lokal),
 * tetapi tetap ada di dalam berkas APK — ini penyembunyian tampilan, bukan rahasia.
 */
function alamatServer(): string {
  let u = process.env['VORA_SERVER_URL']?.trim();
  if (!u) {
    try {
      u = readFileSync('server-url.local', 'utf8').trim(); // dibaca dari folder apps/mobile (tempat perintah cap dijalankan)
    } catch {
      /* tidak ada */
    }
  }
  if (!u || !/^https:\/\/[^/\s]+\/?$/.test(u))
    throw new Error(
      'Isi server-url.local (atau VORA_SERVER_URL) dengan alamat https://… server — lihat apps/mobile/README.md',
    );
  return u.replace(/\/$/, '');
}

const config: CapacitorConfig = {
  appId: 'com.vora.kegiatanit',
  appName: 'Kegiatan IT Vora',
  webDir: 'www',
  server: {
    url: alamatServer(),
    cleartext: false, // hanya HTTPS
    errorPath: 'offline.html', // halaman lokal saat server tak terjangkau (tanpa menampilkan alamat)
  },
  plugins: {
    // Android 15+ (target SDK 36) selalu edge-to-edge: Capacitor menyuntikkan --safe-area-inset-* ke halaman,
    // CSS web memakainya agar bilah atas & navigasi bawah tidak tertutup bilah sistem.
    SystemBars: { insetsHandling: 'css', style: 'DARK' },
  },
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false, // tidak bisa diintip lewat chrome://inspect pada APK rilis
  },
};

export default config;
