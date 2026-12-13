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
- [x] `supabase/tests/rls.sql` lulus terhadap PostgreSQL lokal dengan migrasi terbaru dioverlay dalam transaksi rollback; login/logout aktual dan halaman admin-only masih menunggu kredensial.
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
- [x] `supabase/tests/admin_settings.sql` dan seluruh tes SQL lulus dengan migrasi terbaru dioverlay dalam transaksi rollback.
- [x] Prompt 7.3: kartu Teratas mempertahankan carousel horizontal, menyediakan tinggi judul dua baris, serta menumpuk harga dan aksi; kartu daftar menumpuk harga/aksi pada viewport maksimal 24rem agar tombol tidak terpotong. Tes katalog (11 tes), typecheck, lint, dan build lulus. Browser pada viewport 360 px mengukur stepper 136 px di dalam kartu 162 px; judul/aksi Teratas sejajar dan tombol kartu daftar berada di dalam batas kartu. Tambah/kurang mengubah jumlah dari 1 menjadi 2 lalu kembali ke 1.
- [ ] Terapkan migrasi terbaru secara persisten pada database lokal; migrasi tidak diterapkan agar data lokal tetap utuh dan Supabase CLI tidak tersedia pada sesi QA.
- [ ] Uji deploy `manage-staff` pada project hosted dan penyimpanan logo di Storage hosted.
- [ ] Login aktual admin/staf, akses REST langsung dengan akun staf, QR lintas perangkat, dan deploy hosted belum diuji.

## QA akhir Prompt 7.2

Status berikut mengacu pada kriteria penerimaan bagian 10 plan. “Lolos otomatis” berarti bukti tes yang disebutkan lulus; tidak menyiratkan verifikasi manual atau hosted.

| Kriteria | Status | Bukti / batas verifikasi |
|---|---|---|
| 1. QR dan validasi meja | Lolos otomatis | `HomePage.test.tsx`, `customerSession.test.ts`, `rls.sql`; validasi kode dan meja aktif diuji. |
| 2. Pencarian, filter, Teratas, Rekomendasi, keranjang | Lolos otomatis | `MenuPage.test.tsx`, `cartStore.test.ts`. |
| 3. Opsi sesuai produk dan rincian keranjang | Lolos otomatis | `MenuPage.test.tsx`, `CartPage.test.tsx`, `menu_snapshot.sql`. |
| 4. Perubahan keranjang, pembayaran aktif, total server, nomor order | Lolos otomatis | `CartPage.test.tsx`, `create_order.sql`; nominal dan metode diverifikasi server. |
| 5. Status dan pembukaan ulang order aktif | Lolos otomatis | `StatusPage.test.tsx`, `customer_order_status.sql`. |
| 6. Panggilan pelayan | Lolos otomatis | `AdminWaiterPage.test.tsx`, `waiter_calls.sql`. |
| 7. Transisi dapur dan tampilan pelanggan | Lolos otomatis | `AdminOrdersPage.test.tsx`, `staff_live_orders.sql`, `customer_order_status.sql`. |
| 8. Manajemen menu dan snapshot order lama | Lolos otomatis | `AdminMenuPage.test.tsx`, `menu_admin.sql`, `menu_snapshot.sql`. |
| 9. Feedback privat dan sorotan rating rendah | Lolos otomatis | `CustomerFeedbackPanel.test.tsx`, `feedback.sql`, tes Edge Function `submit-feedback`. |
| 10. Maps dan feedback setara untuk semua rating | Lolos otomatis | Tes `CustomerFeedbackPanel` untuk rating 1–5 dan tautan Maps yang sama. |
| 11. Ponsel, keyboard, keadaan halaman | Sebagian; belum lolos akhir | Tes UI dan pemeriksaan kontras otomatis lulus; viewport 360/390/430 px, desktop, navigasi keyboard menyeluruh, dan seluruh keadaan tiap halaman belum diuji manual. |
| 12. Bayar dulu, antrean, kedaluwarsa | Lolos otomatis | `create_order.sql`, `midtrans_payments.sql`, `staff_live_orders.sql`; kasir kedaluwarsa ditolak, QRIS terverifikasi yang terlambat tetap dapat lunas. |
| 13. Nota, PDF, token | Lolos otomatis | `ReceiptPage.test.tsx`, `customer_order_status.sql`; render PDF font lokal dan pembatasan akses token diuji otomatis, bukan pembayaran Sandbox end-to-end. |
| 14. Signature webhook dan idempotensi | Lolos otomatis | Tes Edge Function `midtrans-webhook` dan `midtrans_payments.sql`; webhook invalid/ganda diuji. |
| 15. Pengaturan admin dan pembatasan staf | Sebagian; belum lolos akhir | `admin_settings.sql`, `rls.sql`, tes halaman/fungsi admin lulus. Login aktual dan permintaan REST langsung memakai akun staf belum diuji. |
| 16. URL, refresh, Back, guard peran | Sebagian; belum lolos akhir | HTTP fallback memberi 200 pada 12 rute halaman dan URL tak dikenal; tes guard `AdminRoutes.test.tsx` lulus. Refresh dan tombol Back di browser serta login aktual belum diuji. |

### Kondisi batas bagian 9

| Kondisi | Status / bukti |
|---|---|
| QR/kode tidak valid, meja nonaktif, tanpa kode | Lolos otomatis: `HomePage.test.tsx`, `customerSession.test.ts`, `rls.sql`. |
| Nama atau meja belum dipilih | Lolos otomatis: `HomePage.test.tsx` dan guard sesi pada tes halaman pelanggan. |
| Produk habis, harga/opsi berubah, server gagal | Lolos otomatis: `MenuPage.test.tsx`, `create_order.sql`, `menu_snapshot.sql`. |
| Keranjang kosong, opsi wajib, catatan panjang | Lolos otomatis: `MenuPage.test.tsx`, `CartPage.test.tsx`, `create_order.sql`. |
| Konfirmasi berulang atau koneksi putus setelah order | Lolos otomatis: tes idempotensi `create-order/index.test.mjs` dan `create_order.sql`. |
| Pembayaran menunggu, gagal, atau dibatalkan | Lolos otomatis: tes `create-qris-payment`, `check-payment-status`, webhook, dan `midtrans_payments.sql`. |
| Order dibatalkan staf dan alasan/langkah berikutnya | Lolos otomatis: `AdminOrdersPage.test.tsx`, `staff_live_orders.sql`. |
| Feedback duplikat, koneksi putus, prompt ditutup | Lolos otomatis: `CustomerFeedbackPanel.test.tsx`, tes Edge Function feedback, `feedback.sql`. |
| Dashboard terputus, pembaruan terakhir, coba lagi | Sebagian: keadaan gagal/coba lagi diuji pada tes dashboard; simulasi koneksi terputus manual belum dilakukan. |
| Tidak dibayar sampai kedaluwarsa | Lolos otomatis: `create_order.sql`; order tidak masuk antrean dan alur pesan ulang diuji. |
| Webhook terlambat / tidak masuk setelah pembayaran | Lolos otomatis: `midtrans_payments.sql` dan tes `check-payment-status`; Sandbox hosted belum diuji. |
| Staf melunasi kasir yang kedaluwarsa | Lolos otomatis: migrasi `20261204000500_expired_cash_payment_rejection.sql`, `create_order.sql`, `staff_live_orders.sql`. |
| Pembatalan setelah lunas / pengembalian manual | Lolos otomatis: `staff_live_orders.sql` dan `AdminOrdersPage.test.tsx`; pengembalian Sandbox hosted belum dijalankan. |
| PDF gagal atau koneksi terputus | Lolos otomatis: `ReceiptPage.test.tsx`; unduhan manual lintas browser belum diuji. |

### Ringkasan bukti tahap 7

- Web: 23 berkas tes, 136 tes lulus; `npm run typecheck`, `npm run lint`, dan `npm run build` lulus.
- Edge Functions: 67 tes Node lulus.
- PostgreSQL lokal: 10 skrip `supabase/tests/*.sql` lulus, masing-masing dengan migrasi `20261204000000`–`20261204000500` dioverlay dan seluruh perubahan di-rollback. Database lokal sendiri masih pada migrasi terdahulu.
- Seluruh 12 rute halaman dan URL tidak dikenal mengembalikan HTTP 200 dari server web lokal. Ini menguji rewrite/fallback, bukan interaksi tombol Back.
- Pemeriksaan kontras untuk pasangan teks/status yang diperiksa memberi rasio minimal 5.18:1. Pemeriksaan otomatis ini tidak menggantikan audit visual semua komponen.
- Pemindaian pola Server Key Midtrans: tidak menemukan kandidat pada worktree atau riwayat Git saat pemeriksaan akhir. `supabase/.env.example` hanya berisi nilai kosong; `web/.env.example` memuat nilai contoh lokal dan kunci anon publik. Tidak ada `.env` aktual yang terlacak; `supabase/functions/.env` diabaikan Git dan nilainya tidak dibaca.
- Pemeriksaan UI browser gagal tersambung ke browser terintegrasi; sesi Chrome pengguna tidak diganggu. Karena itu viewport, Back, login aktual, akses REST dengan akun staf, dan deploy hosted belum terverifikasi.
- Build memberi peringatan ukuran chunk PDF sekitar 1.25 MB; build tetap berhasil.

Prompt 7.2 **belum selesai penuh**: kriteria 11, 15, dan 16 masih memiliki langkah manual yang belum dibuktikan. Jangan tandai tahap 7 selesai sampai langkah tersebut lulus.
