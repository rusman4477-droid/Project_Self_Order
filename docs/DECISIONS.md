# Catatan Keputusan

## 18 November 2026

- **Styling:** menggunakan CSS biasa tanpa pustaka styling tambahan. Kerangka tetap ringan dan tidak menetapkan tema visual sebelum tahap yang membangunnya.
- **Font:** memuat Inter secara lokal melalui `@fontsource/inter`, sesuai identitas visual pada plan dan tanpa ketergantungan CDN.
- **Ikon:** tidak menambahkan pustaka ikon karena halaman kerangka belum memerlukan ikon.
- **Routing:** menggunakan React Router dengan satu kerangka untuk setiap halaman pada tabel 5.0. `/` dan `/m/:kode` memakai halaman awal yang sama.
- **Hosting:** menyiapkan rewrite untuk Vercel dan Netlify agar URL aplikasi diarahkan ke `index.html`.
- **Secret backend:** nama `SUPABASE_SERVICE_ROLE_KEY` dan `MIDTRANS_SERVER_KEY` hanya dicantumkan sebagai secret Edge Function di contoh lingkungan Supabase. Tidak ada nilainya di repositori.
- **Versi toolchain:** menurunkan Vite ke 6.4.6 dan `@vitejs/plugin-react` ke 4.7.0. Versi 6.2.7 yang disarankan `npm audit` menambah advisory Vite lain, jadi dipilih patch terbaru yang aman dalam major 6.
- **Advisory dependensi:** advisory high `picomatch` masih ada melalui dependensi development Vite dan TypeScript ESLint, tanpa versi upstream yang sudah ditambal. Downgrade tidak menghilangkannya; keputusan ini mengikuti permintaan downgrade tanpa beralih ke Vite yang memiliki advisory tambahan. Audit dependensi produksi tetap bersih.
- **Status dapur sebelum pembayaran:** `orders.kitchen_status` bernilai `NULL` sampai pembayaran terverifikasi; saat lunas, status pertama menjadi `baru`. Constraint database mencegah order menunggu pembayaran masuk antrean dapur.
- **Akses kode meja:** kode QR disimpan di `dining_tables.public_code` dan tidak dapat dibaca langsung oleh anon. Fungsi publik hanya mengembalikan ID/label meja aktif atau hasil validasi kode.
- **Pembatasan peran database:** anon hanya membaca katalog aktif dan data publik melalui fungsi; staf memakai kebijakan RLS dan trigger untuk membatasi perubahan status, pelunasan kasir, panggilan, dan ketersediaan. Status lunas QRIS hanya dapat diubah oleh server.
- **Nominal dan nomor pesanan:** seluruh nominal disimpan sebagai integer rupiah, tarif pajak/layanan sebagai basis poin integer. Nomor dialokasikan atomik per tanggal zona waktu kafe dan tidak menggunakan ulang nomor yang sudah teralokasi.
- **Data order historis:** item order menyimpan snapshot nama, harga, opsi, catatan, dan subtotal. Percobaan pembayaran hanya menyimpan ringkasan notifikasi, bukan kredensial atau payload rahasia.
- **Sumber data seed:** `menu.html` tidak tersedia di repo, jadi seed memakai 16 nama menu dan harga contoh yang masuk akal untuk kafe simulasi di Tarakan. Data ini hanya untuk pengujian, foto/logo kosong, dan tidak menambahkan rating atau estimasi waktu rekaan.
- **Identitas seed:** tabel, kategori, menu, opsi, dan order memakai ID fixture tetap agar relasi dan pengulangan seed stabil. Kode QR meja dibuat acak satu kali dan dipertahankan saat seed diulang; token order contoh dibuat oleh database agar tidak tertanam sebagai token yang mudah ditebak.
- **Akun contoh lokal:** skrip membuat akun melalui Supabase Auth Admin API, mengatur ulang kata sandi dari variabel lokal, dan melakukan upsert profil. Atas persetujuan eksplisit pemilik proyek, skrip boleh membaca service-role key dari `.env` lokal yang diabaikan Git; key tidak disimpan di kode, dicetak, atau dipakai frontend. URL QR memakai `APP_BASE_URL`, dengan default `http://localhost:5173`.

- **Komponen tahap 2.1:** membangun sistem tema dan komponen dasar dalam CSS biasa serta React, tanpa membuat rute atau halaman demo baru. Energi visual `1`, ritme `1`, gerak `1`, karena sistem ini harus memberi identitas yang tenang dan mudah dipindai. Bayangan hanya dipakai pada kartu dan panel bawah sebagai penanda elevasi, bukan sebagai gaya seluruh halaman.
- **Kontras tahap 2.1:** pemeriksaan skrip menetapkan pasangan teks utama, sekunder, oranye, merah, sukses, peringatan, dan bahaya. Semua lolos 4.5:1 setelah warna merah disesuaikan dari `#DC2626` menjadi `#B91C1C`; hasil merah pada latar merah muda naik dari 4.41:1 menjadi lebih dari 4.5:1. Oranye terang `#F97316` hanya dipakai sebagai aksen non-teks, sementara teks dan tombol oranye memakai `#C2410C`.
- **Sesi pelanggan Prompt 2.2:** nama dipangkas dan dibatasi 40 karakter Unicode (code point); localStorage menyimpan nama, ID meja, dan label meja. Meja QR divalidasi lewat RPC `validate_table_code`; pilihan manual diambil dan dicek ulang lewat `list_active_tables` saat sesi disimpan, agar meja yang baru dinonaktifkan ditolak.
- **Tampilan awal Prompt 2.2:** screen dibaca sebagai formulir sesi pelanggan dengan ENERGY 1 / RHYTHM 1 / MOTION 1. Satu kolom mengurutkan nama, meja, lalu tindakan utama supaya langkahnya mudah dipindai pada ponsel; nama kafe dan label meja asli menjadi identitas halaman, tanpa ilustrasi atau ikon tambahan. Inter dan palet mengikuti sistem tema tahap 2.1; warna oranye kuat dipusatkan pada tombol utama.
- **Katalog Prompt 2.3:** role `anon` mengambil kategori dan menu aktif lewat RPC `get_public_menu`; akses SELECT langsung ke tabel kategori, produk, dan opsi dicabut. RPC mengembalikan data minimum yang diperlukan katalog, termasuk ketersediaan dan keberadaan grup opsi, sehingga pencarian dan filter bekerja tanpa membaca tabel pelanggan.
- **Antarmuka katalog Prompt 2.3:** ENERGY 1 / RHYTHM 2 / MOTION 1. Teratas memakai scroll horizontal untuk menonjolkan pilihan singkat, rekomendasi dan menu tanpa penanda memakai daftar vertikal agar mudah dipindai; bayangan tipis hanya mengangkat kartu dan bilah keranjang dari latar. Oranye kuat dipusatkan pada harga dan aksi tambah, merah hanya menandai menu habis.
- **Ikon katalog:** menggunakan `lucide-react` dari paket lokal untuk ikon pencarian, tambah/kurang, keranjang, kembali, ubah, dan habis; tiap ikon mewakili tindakan yang sama pada labelnya dan tidak dimuat dari CDN.
- **Foto katalog:** `image_path` absolut hanya diterima sebagai URL HTTP(S); path relatif diarahkan ke bucket publik Supabase Storage `menu-photos`, sesuai kebutuhan foto menu yang opsional. Pengunggahan foto dan kebijakan bucket tetap di tahap manajemen menu.
- **Draft keranjang Prompt 2.3:** setiap baris memiliki kunci dari produk, pilihan, dan catatan; penyimpanan hanya memuat draft menu. Saat menu termuat kembali, item yang tidak aktif/habis dibuang dan harga/nama diperbarui dari data server. Total di katalog bersifat sementara dan tidak menggantikan perhitungan checkout server.
- **Tautan ulasan katalog:** URL Maps hanya ditampilkan jika nilai pengaturan kafe valid dan memakai skema HTTP(S); tidak ada rating agregat atau angka ulasan.

- **Kustomisasi produk Prompt 2.4:** grup opsi dan pilihan dimuat lewat RPC publik khusus produk, bukan pilihan global. Pilihan wajib, minimum, maksimum, dan biaya tambahan diuji di panel; catatan dibatasi 140 karakter pada UI dan preview server.
- **Keranjang Prompt 2.4:** tampilan keranjang dan checkout tidak menghitung order sungguhan. Preview server menghitung subtotal, pajak/layanan, dan total dari snapshot menu saat ini, serta menolak produk habis, pilihan tidak valid, jumlah tidak valid, dan catatan terlalu panjang.
- **Metode pembayaran Prompt 2.4:** metode QRIS dan kasir hanya ditampilkan dari pengaturan kafe yang dibaca lewat RPC publik. Konfirmasi tidak membuat order; pengiriman sungguhan tetap ditunda sampai Prompt 3.3.

- **Idempotensi Prompt 3.1:** browser mengirim UUID v4 per konfirmasi. Server menyimpan hash SHA-256 dari input order yang dinormalisasi hanya setelah transaksi berhasil; pengulangan yang sama menerima kembali respons semula, sedangkan pemakaian kunci untuk input berbeda ditolak. Kunci yang berhasil tidak kedaluwarsa agar retry lama tidak membuat order kedua.
- **Kontrak `create-order` Prompt 3.1:** `POST` menerima tepat satu `table_id`/`table_code`, nama, item (`product_id`, `quantity` 1–100, `option_ids`, `note` maksimal 140 karakter), `payment_method`, dan UUID v4 `idempotency_key`. Satuan harga/biaya/pajak/total tidak diterima dari browser. Respons `201` untuk order baru dan `200` untuk replay berisi hanya `order_number`, `token`, `total_rupiah`, `expires_at` UTC, dan `payment_method`. Kode error stabil: `INVALID_REQUEST`, `INVALID_NAME`, `EMPTY_CART`, `INVALID_QUANTITY`, `NOTE_TOO_LONG`, `TABLE_UNAVAILABLE`, `PRODUCT_UNAVAILABLE`, `INVALID_OPTIONS`, `PAYMENT_METHOD_DISABLED`, `IDEMPOTENCY_KEY_REUSED`, `ACTIVE_ORDER_LIMIT`, `INTERNAL_ERROR`.
- **Batas order aktif Prompt 3.1:** transaksi mengunci baris meja sebelum memeriksa jumlah order sehingga dua permintaan serentak tidak dapat melewati batas 3. Order menunggu pembayaran dihitung aktif; order lunas tetap aktif selama status dapurnya baru, disiapkan, atau siap.
- **Pembayaran Prompt 3.1:** `mark_order_paid` menerima ID order tanpa menerima ID staf dari pemanggil. Staf aktif hanya dapat melunasi metode kasir; service role hanya metode QRIS. Fungsi mengembalikan `true` untuk order yang telah lunas, dan `false` untuk order kedaluwarsa/dibatalkan.
- **Kedaluwarsa Prompt 3.1:** deadline disimpan sebagai `created_at + payment_timeout_minutes` saat order dibuat. `pg_cron` menjalankan sweep setiap menit; pelunasan dan pembuatan order juga memeriksa deadline. Fungsi `expire_order_if_overdue` disiapkan untuk dipanggil server sebelum membaca status berbasis token pada prompt status pesanan.
- **Kebijakan QRIS Prompt 3.2 (disetujui pemilik, 18 November 2026):** status gagal/kedaluwarsa pada percobaan tidak menutup order, sehingga pelanggan dapat retry sampai tenggat order. Settlement/capture yang diverifikasi tetap melunasi QRIS walau order sudah kedaluwarsa lokal; ini menghindari menyembunyikan pembayaran yang benar-benar diterima. Pembayaran kasir yang terlambat tetap ditolak.
- **Penyimpanan QRIS Prompt 3.2:** satu percobaan aktif menyimpan URL QR Midtrans Sandbox agar permintaan ulang menerima QR yang sama. Order menyimpan waktu check terakhir; GET Status dibatasi 10 detik per order melalui RPC yang mengunci order.
- **Integrasi Midtrans Prompt 3.2:** Core API Sandbox memakai charge GoPay untuk menghasilkan QR yang dapat dibayar oleh aplikasi QRIS; notifikasi pemindaian QRIS mengidentifikasi `payment_type` sebagai `qris`. Browser menerima URL QR dan deadline order, bukan Server Key.
- **Simulasi kasir Prompt 3.1:** sebelum dashboard Tahap 4, uji pelunasan dapat dijalankan di psql lokal sebagai `postgres`:
  ```sql
  BEGIN;
  SELECT set_config('request.jwt.claim.sub', '<uuid staf aktif>', true);
  SELECT set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  SELECT public.mark_order_paid(orders.id)
  FROM public.orders AS orders
  WHERE orders.order_number = '<nomor pesanan>'
    AND orders.payment_method = 'kasir';
  ROLLBACK;
  ```
  Hasil `true` berarti lunas; `false` berarti sudah kedaluwarsa/dibatalkan. Ganti `ROLLBACK` dengan `COMMIT` hanya bila perubahan ingin disimpan.

- **Lookup status pelanggan Prompt 3.3:** halaman status memanggil Edge Function `get-order` dengan token UUID. Fungsi memakai RPC yang hanya dapat dieksekusi `service_role`, mengembalikan snapshot order yang diizinkan, dan menyertakan data nota hanya setelah pembayaran tercatat lunas. Browser tidak membaca tabel order atau pembayaran.
- **Polling status Prompt 3.3:** status order diperbarui setiap 5 detik. Pengecekan cadangan Midtrans dijalankan setiap 10 detik hanya untuk QRIS yang memiliki percobaan aktif. Tidak memakai Realtime pelanggan agar tidak membuka akses tabel.
- **Pindah ke kasir Prompt 3.3:** atas pilihan pemilik, order QRIS hanya dapat dipindah setelah percobaan QRIS tidak lagi pending, pembayaran order masih menunggu, batas bayar belum lewat, dan kasir aktif. RPC menolak pergantian saat transaksi QRIS masih pending.
- **Tampilan QRIS Prompt 3.3:** mengikuti kontrak plan 12.6, browser menampilkan URL gambar QR yang diberikan server Midtrans. Pustaka QR tidak dipakai karena mengodekan URL gambar akan menghasilkan QR tautan biasa, bukan kode pembayaran.
- **Pesan ulang Prompt 3.3:** snapshot order lama dipetakan ke menu dan pilihan aktif berdasarkan nama grup/pilihan. Harga selalu dimuat ulang dari katalog server; jika item atau pilihan sudah tidak tersedia, pelanggan menerima pesan dan tidak dibuatkan order otomatis.
- **Antarmuka status Prompt 3.3:** ENERGY 1 / RHYTHM 2 / MOTION 1. Ringkasan pembayaran, progres lima tahap, panel pembayaran, dan snapshot item disusun menurut tindakan pelanggan berikutnya. Ikon jam, centang, dapur, paket, dan silang menandai makna status; teks tetap ditampilkan agar warna bukan satu-satunya penanda.
