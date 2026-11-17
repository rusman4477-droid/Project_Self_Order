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

