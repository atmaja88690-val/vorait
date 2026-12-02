/**
 * Token warna Design §5: biru tua (primer), cyan (info), lime (selesai), maroon (bahaya), ungu (aksen).
 * Pola tampilan mengikuti Nuraline Admin (panel bertepi tebal, tombol berbayang, header tabel kapital).
 * Warna permukaan lewat variabel CSS (index.css) → tema terang & gelap (kelas `dark` di <html>).
 */
const v = (n) => `rgb(var(--c-${n}) / <alpha-value>)`;
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        latar: v('latar'),
        panel: v('panel'),
        panel2: v('panel2'),
        garis: v('garis'),
        tepi: v('tepi'),
        teks: v('teks'),
        redup: v('redup'),
        primer: v('primer'),
        primer2: v('primer2'),
        sorot: v('sorot'),
        navy: { 700: '#1f3f6e', 800: '#13294b' },
        maroon: { 100: '#fde2e2', 700: '#7f1d1d' },
      },
    },
  },
};
