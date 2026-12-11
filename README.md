# UNO Online — Netlify

## Isi project
- `public/index.html` — game UI, login/register, bot mode, multiplayer lobby, card engine, store and redeem UI.
- `netlify/functions/api.mjs` — API for accounts, persistent balances/items, redeem codes and room state.
- `netlify.toml` — Netlify publish and Functions configuration.

## Deploy ke Netlify
1. Upload project ini ke repository GitHub.
2. Di Netlify pilih **Add new site → Import an existing project** lalu pilih repository.
3. Build command boleh dikosongkan; publish directory: `public`.
4. Deploy. Netlify akan membaca `netlify.toml` dan memasang dependency dari `package.json`.
5. Buka URL Netlify. Daftar akun lalu login.

Netlify Blobs menyimpan akun, koin, item, dan room di sisi server. Jangan menghapus site atau mengganti konfigurasi Blobs jika ingin mempertahankan data. Untuk project produksi, aktifkan proteksi abuse/rate-limit dan pindahkan validasi penuh setiap aksi permainan ke server.

## Catatan gameplay
- Deck UNO klasik 108 kartu, empat warna: merah, kuning, hijau, biru.
- 7 kartu per pemain; draw satu kartu; Wild, Wild Draw Four, Skip, Reverse, Draw Two, UNO call, dan challenge +4.
- Stacking +2/+4 tidak digunakan.
- Fitur Store Intip Kartu dan Buang 2 adalah power-up khusus game ini, bukan aturan resmi UNO.
- Kode `adminthx` memberi 100.000 koin satu kali per akun.
- Pemenang mendapat 10 koin.
