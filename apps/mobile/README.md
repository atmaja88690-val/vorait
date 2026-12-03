# Aplikasi Android — Kegiatan IT Vora (Capacitor 8)

Aplikasi ini membuka situs Kegiatan Tim IT Vora di WebView **tanpa bilah alamat**. Login, cookie, dan
keamanan sama persis dengan versi web; tampilan ter-update dari server tanpa memasang ulang APK.

**Alamat server tidak disimpan di repo.** Isi berkas `server-url.local` (diabaikan git) di folder ini.
Alamat tidak tampil di layar aplikasi, tetapi tetap ada di dalam berkas APK: ini menyembunyikan tampilan,
bukan merahasiakan. Perlindungan yang sesungguhnya tetap login, kunci akun, dan batas laju di server.

## Prasyarat di PC
- Node 22 atau lebih baru, Git Bash
- Android Studio terbaru (menyertakan JDK 21) + Android SDK Platform 36
- Variabel `JAVA_HOME` menunjuk ke JDK 21 dan `ANDROID_HOME` ke folder SDK

## Build
```
cd apps/mobile
npm ci
echo "https://ALAMAT-SERVER" > server-url.local      # satu baris, tanpa garis miring di akhir
npm run sinkron                                       # siapkan halaman offline + cap sync android
cd android && ./gradlew assembleDebug                 # APK uji: app/build/outputs/apk/debug/app-debug.apk
```

## APK rilis (ditandatangani)
1. Buat kunci sekali saja dan **simpan di luar repo** (hilang = APK baru tidak bisa memperbarui yang lama):
   `keytool -genkeypair -v -keystore ~/vora-rilis.jks -alias vora -keyalg RSA -keysize 2048 -validity 10000`
2. Buat `android/keystore.properties` (diabaikan git):
   ```
   storeFile=C:/Users/NAMA/vora-rilis.jks
   storePassword=...
   keyAlias=vora
   keyPassword=...
   ```
3. `cd android && ./gradlew assembleRelease` → `app/build/outputs/apk/release/app-release.apk`

## Ikon & layar pembuka
`python alat/buat-ikon.py` (butuh Pillow) membuat ulang ikon dan layar pembuka dari desain kalender bertanda centang.
