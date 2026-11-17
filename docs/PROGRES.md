# Progres Implementasi MakanKuy

## Tahap 1: Fondasi

- [x] Prompt 1.1: struktur web, React/Vite/TypeScript strict, ESLint, Prettier, routing, kerangka 12 halaman, rewrite hosting, dan contoh lingkungan.
- [x] `docs/PLAN_KONTEKS_MAKANKUY.md` tersedia dan dipertahankan sebagai acuan.
- [x] Prompt 1.2: skema inti, enum, RLS peran, nomor pesanan atomik, fungsi publik meja, dan skrip uji SQL (lulus uji PGlite).
- [ ] Verifikasi migrasi pada Supabase/PostgreSQL lokal; CLI Supabase dan PostgreSQL/Docker tidak tersedia di lingkungan ini.
- [ ] Fondasi Supabase tahap 1: seed, akun, dan konfigurasi Sandbox.
- [ ] Selesai seluruh Tahap 1 sesuai Bagian 13 plan.

## Tahap 2: Sesi pelanggan dan katalog

- [ ] Validasi meja, sesi pelanggan, pencarian/filter menu, keranjang, dan tema visual.

## Tahap 3: Checkout bayar-dulu

- [ ] Pembuatan pesanan, token akses, Midtrans Sandbox, status pesanan, dan nota PDF.

## Tahap 4: Dashboard dapur dan kasir

- [ ] Pengelolaan status pesanan, pembayaran kasir, dan sinkronisasi.

## Tahap 5: Manajemen menu dan panggil pelayan

- [ ] Produk, kategori, opsi, ketersediaan, dan permintaan pelayan.

## Tahap 6: Rating privat dan feedback

- [ ] Feedback pelanggan, dashboard feedback, dan tautan Google Maps yang netral.

## Tahap 7: Penyempurnaan

- [ ] Kondisi gagal/kosong/memuat, aksesibilitas, responsivitas, kontrol akses, dan uji ulang.
