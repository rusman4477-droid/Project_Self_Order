# Progres Implementasi MakanKuy

## Tahap 1: Fondasi

- [x] Prompt 1.1: struktur web, React/Vite/TypeScript strict, ESLint, Prettier, routing, kerangka 12 halaman, rewrite hosting, dan contoh lingkungan.
- [x] `docs/PLAN_KONTEKS_MAKANKUY.md` tersedia dan dipertahankan sebagai acuan.
- [x] Prompt 1.2: skema inti, enum, RLS peran, nomor pesanan atomik, fungsi publik meja, dan skrip uji SQL (lulus uji PGlite).
- [x] Verifikasi migrasi dan uji RLS pada PostgreSQL lokal; CLI Supabase tidak tersedia, database lokal dijalankan melalui Docker.
- [x] Prompt 1.3: seed pengaturan, 10 meja, 16 menu, grup opsi, dan 8 order contoh; seed dijalankan dua kali tanpa duplikasi.
- [x] Skrip akun contoh dan pencetakan URL QR dibuat; autentikasi end-to-end masih menunggu `.env` lokal.
- [x] Uji regresi RLS Prompt 1.2 tetap lulus setelah fixture kode meja dan nomor order diisolasi dari seed.
- [ ] Buat dan uji login akun `admin@contoh.test` serta `staf@contoh.test` setelah variabel lokal `.env` diisi.
- [ ] Konfigurasi akun Midtrans Sandbox.
- [ ] Selesai seluruh Tahap 1 sesuai Bagian 13 plan.

## Tahap 2: Sesi pelanggan dan katalog

- [x] Prompt 2.1: tema visual, komponen dasar, util Rupiah/WITA, kontras, dan tes interaksi dasar.
- [x] Prompt 2.2: sesi nama dan meja, validasi kode QR melalui RPC, pemilih meja aktif, persistensi lokal, dan guard katalog/keranjang.
- [x] Prompt 2.3: katalog menu, pencarian/filter, Teratas/Rekomendasi, keranjang draft persisten, dan header sesi.
- [x] Prompt 2.4: panel kustomisasi produk, validasi opsi, halaman keranjang, rincian biaya, metode pembayaran aktif, dan pemeriksaan preview server.

## Tahap 3: Checkout bayar-dulu

- [x] Prompt 3.1: Edge Function `create-order`, validasi dan kalkulasi harga server, token/nomor/idempotensi, batas order per meja, pelunasan kasir/server atomik, dan kedaluwarsa terjadwal.
- [x] Implementasi Prompt 3.2: Edge Function QRIS, webhook terverifikasi/idempoten, pengecekan status ber-rate-limit, percobaan pembayaran, dan panduan Sandbox.
- [x] Prompt 3.3 (sisi pelanggan): checkout idempoten, daftar token aktif, Edge Function `get-order`, halaman status, polling, countdown, QRIS/kasir, retry, pembatalan, kedaluwarsa, dan pesan ulang.
- [x] Prompt 3.4: snapshot nota aman melalui token dan endpoint staf, tampilan nota di status dan URL nota, PDF Inter WOFF A6 yang bisa dipaginasi, penanda mode server, status batal/refund, serta gagal-coba lagi.
- [x] Uji UI checkout/status, Edge Functions, dan RPC status/pindah kasir di PostgreSQL lokal dalam transaksi yang di-rollback; PDF dirender dengan font WOFF tertanam dan teksnya bisa diekstrak pada fixture A6 satu halaman.
- [ ] Uji Sandbox end-to-end dan buka tautan dari perangkat lain masih memerlukan kunci Sandbox, simulasi QRIS, dan pemeriksaan manual.

## Tahap 4: Dashboard dapur dan kasir

- [x] Prompt 4.1: login Supabase Auth, guard dan hak akses per peran, shell navigasi responsif, tombol keluar, dan hitungan navigasi dari data order/panggilan.
- [x] Tes UI guard untuk akses langsung, pengembalian ke rute tujuan, staf/admin, login form, hitungan berlabel, dan keluar.
- [ ] Jalankan `supabase/tests/rls.sql` di database lokal dan uji login/logout serta halaman admin-only memakai akun uji lokal; belum dilakukan karena kredensial lokal tidak tersedia.
- [x] Prompt 4.2: antrean tiga status hanya untuk pesanan lunas, pembayaran kasir terpisah, transisi dan pembatalan server-side, nota staf, Realtime dengan polling, serta kondisi kosong/gagal.
- [x] Tes UI antrean, pembayaran kedaluwarsa, transisi, pembatalan, dan pengumuman Realtime; tes SQL fungsi/order berjalan dalam transaksi rollback lokal.
- [ ] Uji end-to-end dengan sesi staf, webhook QRIS, dan halaman pelanggan pada browser masih memerlukan kredensial serta pembayaran Sandbox.

## Tahap 5: Manajemen menu dan panggil pelayan

- [x] Prompt 5.1: pengelolaan produk, kategori, grup/pilihan opsi, foto, ketersediaan staf, arsip dan pemulihan.
- [x] Tes UI menu, batas 2 MB dan format foto, RLS staf, policy Storage, serta snapshot nama/harga order lama.
- [x] Prompt 5.2: panggilan pelanggan berbasis token, cooldown/deduplikasi server per meja, halaman pelayan dengan aksi tercatat staf, Realtime/polling, badge navigasi, dan jalur koreksi meja.
- [x] Tes Edge Function, UI status/pelayan/keranjang, serta migrasi dan tes SQL waiter-call pada transaksi lokal yang di-rollback.

## Tahap 6: Rating privat dan feedback

- [x] Prompt 6.1: rating dan komentar privat berbasis token, satu masukan per pesanan, prompt selesai yang dapat ditutup dan muncul ulang sekali, serta tautan Google Maps netral.
- [x] Tes Edge Function, SQL/RLS, rating keyboard, duplikat, retry koneksi, penutupan prompt, dan kesetaraan tautan Google Maps untuk rating 1–5.
- [x] Prompt 6.2: inbox feedback admin, prioritas rating 1–3, filter WITA, status tindak lanjut eksplisit, catatan internal, dan ringkasan nyata.
- [x] Tes halaman admin, filter/paginasi, pembaruan tindak lanjut, guard staf, RLS anon/staf, larangan edit rating/komentar/order, batas catatan server, serta kecocokan agregat SQL.
- [ ] Uji login langsung memakai akun lokal `staf@contoh.test` dan panggilan HTTP PostgREST masih memerlukan akun/kredensial lokal; guard UI dan kebijakan API diuji lewat UI test dan SQL RLS.

## Tahap 7: Penyempurnaan

- [x] Prompt 7.1: pengaturan kafe, unggah logo, meja, regenerasi kode dan QR, cetak QR, serta pengelolaan akun staf khusus admin.
- [x] Tes halaman dan layanan pengaturan, guard staf, konversi persentase ke basis poin, tujuan QR dari `VITE_PUBLIC_URL`, dan Edge Function akun staf.
- [ ] Jalankan migrasi serta `supabase/tests/admin_settings.sql` pada database lokal; verifikasi login admin/staf dan pindai QR dengan perangkat terpisah setelah konfigurasi tersedia.
- [ ] Uji deploy `manage-staff` pada project hosted dan penyimpanan logo di Storage hosted.
- [ ] Kondisi gagal/kosong/memuat, aksesibilitas, responsivitas, kontrol akses, dan uji ulang.
