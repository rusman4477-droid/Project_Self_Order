# Plan dan Konteks Implementasi — MakanKuy

**Status:** Spesifikasi untuk programmer/AI agent (keputusan di bagian 11 dan 12 sudah ditetapkan)  
**Tanggal:** 14 November 2026  
**Sumber konteks:** PRD proyek, halaman awal `index.html`, katalog `menu.html`, dan referensi gambar menu yang dikirim pengguna.

## 1. Ringkasan proyek

MakanKuy adalah aplikasi web self-service untuk kafe. Karena kafe yang akan memakainya belum ditentukan, proyek ini dibangun sebagai simulasi untuk satu kafe fiktif bernama **Makan Kuy** (Tarakan). Pelanggan membuka halaman melalui QR Code atau NFC di meja, memilih makanan/minuman, membuat pesanan, lalu melihat perkembangan pesanan dari ponsel. Pengelola memakai dashboard untuk memproses pesanan, memperbarui menu, melihat masukan pelanggan, dan menindaklanjuti permintaan bantuan.

Tujuan utamanya adalah membuat pemesanan dari meja mudah dilakukan tanpa antre di kasir, sambil memberi pemilik tempat saluran umpan balik yang rapi dan privat.

**Judul proyek yang disarankan:** Rancang Bangun Sistem Pemesanan Makanan dan Dashboard Manajemen Kafe Berbasis Web Menggunakan QR Code.

## 2. Arah produk dan batas MVP

- Satu kafe saja, berupa simulasi: kafe yang akan memakai sistem belum ditentukan, jadi seluruh sistem dibangun untuk satu kafe fiktif bernama Makan Kuy. Tidak ada fitur multi-kafe (lihat 12.5). Data kafe (nama, logo, alamat, URL Google Maps, pajak) adalah data contoh yang tersimpan di database sebagai pengaturan kafe, bukan tertanam di kode.
- Situs ini **multi-halaman, bukan one page**: halaman awal, katalog, keranjang, status pesanan, nota, dan dashboard masing-masing punya halaman dan URL sendiri. Daftar halaman dan aturan navigasinya ada di 5.0.
- Pelanggan tidak perlu membuat akun. Nama panggilan dan meja cukup untuk membuat pesanan. Untuk mencegah pesanan fiktif, pesanan baru diproses setelah pembayaran terverifikasi (lihat 11.3).
- Alur pelanggan harus nyaman dipakai di ponsel, dengan tombol besar, tulisan terbaca, dan langkah sesedikit mungkin.
- Dashboard dipakai oleh pemilik/staf dengan akun yang dilindungi. Data pesanan dan umpan balik tersimpan di backend agar dapat dilihat dari perangkat berbeda.
- Katalog, harga, varian, stok, dan ketersediaan menu berasal dari data yang dikelola admin; jangan menanam data produksi hanya di HTML.
- QR Code menjadi jalur utama. NFC dapat membuka URL yang sama jika perangkat mendukungnya. Jika kode meja tidak terbaca atau pelanggan membuka situs langsung, sediakan pilihan meja manual yang divalidasi.
- Pembayaran wajib dilakukan sebelum pesanan diproses: QRIS lewat Midtrans (mode Sandbox untuk MVP) atau bayar di kasir yang ditandai lunas oleh staf. Setelah lunas, pelanggan menerima nota yang dapat diunduh sebagai PDF (lihat 5.6). Rincian mengikuti bagian 11 dan 12.

## 3. Peran pengguna

### Pelanggan

Melihat menu, mencari dan memfilter produk, memilih varian, mengirim pesanan, memilih cara pembayaran yang tersedia, memantau status, memanggil pelayan, dan memberi masukan secara sukarela.

### Pemilik/admin

Mengelola menu dan pengaturan kafe, melihat semua pesanan, mengubah status pesanan, meninjau masukan privat, melihat ringkasan rating, serta menindaklanjuti panggilan pelayan.

### Staf dapur/pelayan

Melihat pesanan yang perlu dikerjakan, membaca varian dan catatan dengan jelas, memperbarui status, menandai pembayaran kasir sebagai lunas, serta menandai permintaan bantuan sebagai ditangani. Hak aksesnya dapat dibatasi dari halaman admin penuh.

## 4. Alur pelanggan

1. Pelanggan memindai QR meja atau membuka tautan NFC.
2. Sistem memvalidasi meja dari tautan. Jika tidak ada data meja yang valid, pelanggan memilih/mengetik meja yang tersedia. Nama panggilan diminta sebelum masuk ke katalog.
3. Pelanggan memilih menu dan opsi produk. Keranjang menyimpan pilihan selama pelanggan berpindah halaman atau kembali ke katalog.
4. Pelanggan memeriksa keranjang, mengubah jumlah, menghapus item, memilih metode pembayaran, lalu mengonfirmasi pesanan.
5. Server membuat nomor pesanan dengan status pembayaran "menunggu pembayaran". Harga akhir dihitung/ditetapkan oleh server. Pesanan belum masuk antrean dapur.
6. Pelanggan membayar: lewat QRIS (terverifikasi otomatis oleh Midtrans) atau di kasir (staf menandai lunas). Jika batas waktu bayar habis, pesanan kedaluwarsa.
7. Setelah lunas, pesanan masuk antrean dapur dan pelanggan melihat nota yang dapat diunduh sebagai PDF. Halaman status tetap bisa dibuka kembali dari katalog selama pesanan masih aktif.
8. Ketika pesanan siap, tampilkan status yang jelas. Setelah layanan selesai, pelanggan boleh memberi rating internal dan komentar privat atau membuka Google Maps untuk menulis ulasan sendiri. Semua pilihan bersifat sukarela.

## 5. Halaman dan perilaku yang dibutuhkan

### 5.0 Struktur halaman (multi-halaman, bukan one page)

Situs ini terdiri dari beberapa halaman terpisah. Setiap halaman memiliki URL sendiri sehingga tombol kembali, refresh, bookmark, dan tautan langsung (termasuk dari QR/NFC) berfungsi. Jangan menggabungkan semuanya menjadi satu halaman.

**Halaman pelanggan (tanpa login)**

| # | Halaman | URL | Fungsi | Rujukan |
|---|---|---|---|---|
| 1 | Halaman awal / identitas pesanan | `/` dan `/m/{kode-acak}` | isi nama panggilan, konfirmasi meja | 5.1 |
| 2 | Katalog menu | `/menu` | cari, filter, Teratas/Rekomendasi, tambah item | 5.2 |
| 3 | Keranjang dan checkout | `/keranjang` | periksa item, rincian biaya, pilih pembayaran, konfirmasi | 5.3 |
| 4 | Status pesanan dan pembayaran | `/status/{token}` | instruksi bayar, progres dapur, Panggil Pelayan, prompt rating | 5.3–5.5 |
| 5 | Nota | `/status/{token}/nota` | tampil nota dan unduh PDF | 5.6 |
| 6 | Tautan tidak valid | semua URL lain | pesan jelas dan jalan kembali ke `/` | 9 |

**Halaman dashboard (perlu login)**

| # | Halaman | URL | Fungsi | Rujukan |
|---|---|---|---|---|
| 7 | Masuk | `/admin/masuk` | login admin/staf | 12.4 |
| 8 | Pesanan live | `/admin` | tiga kolom status, tab Menunggu Pembayaran, tandai lunas | 6.1 |
| 9 | Permintaan pelayan | `/admin/pelayan` | daftar dan penanganan permintaan | 6.4 |
| 10 | Manajemen menu | `/admin/menu` | produk, kategori, grup opsi | 6.2 |
| 11 | Rating dan feedback | `/admin/feedback` | khusus admin | 6.3 |
| 12 | Pengaturan | `/admin/pengaturan` | khusus admin: pengaturan kafe, meja dan QR, akun staf | 11, 12 |

**Aturan navigasi**

- Alur pelanggan: 1 → 2 → 3 → 4 → 5. Dari katalog, header memberi akses ke halaman status pesanan aktif.
- Bukan halaman tersendiri, melainkan panel di atas halaman yang sedang dibuka: kustomisasi produk (varian, opsi, catatan) di katalog, dan prompt rating di halaman status.
- Nama panggilan, meja, dan draft keranjang disimpan di browser sehingga tidak hilang saat refresh atau pindah halaman. Membuka `/menu` atau `/keranjang` tanpa nama dan meja mengarahkan ke `/` dengan pesan singkat.
- `/status/{token}` dapat dibuka dari perangkat mana pun lewat tautan, tanpa nama dan meja.
- Semua URL `/admin/*` kecuali `/admin/masuk` memerlukan login; belum login diarahkan ke `/admin/masuk`. Staf yang membuka halaman khusus admin melihat pesan tidak punya akses (hak juga ditegakkan di database, lihat 12.4).
- Navigasi dashboard (menu samping, atau tab bawah di ponsel) menampilkan penanda jumlah pesanan menunggu bayar, pesanan baru, dan panggilan aktif, tidak hanya dengan warna.
- Setiap halaman memiliki kondisi memuat, kosong, dan gagal (bagian 8).

### 5.1 Halaman awal / identitas pesanan

**Tujuan:** mengikat sesi pemesanan dengan nama pelanggan dan meja yang benar.

- Pertahankan fungsi semantik form yang sudah ada pada `index.html`; tampilan boleh dirombak sesuai arah visual proyek.
- Tampilkan nama kafe dan kalimat singkat bahwa pelanggan dapat memesan dari meja.
- Field nama panggilan wajib. Nomor meja diisi dari QR/NFC jika tersedia; jika tidak, tampilkan input/pemilih meja.
- Jika meja berasal dari tautan QR, tampilkan nomor yang terdeteksi dan sediakan tindakan edit sebelum pesanan dikirim. Server tetap memvalidasi bahwa meja tersebut memang terdaftar.
- Tombol utama memulai pemesanan. Tampilkan pesan kesalahan di dekat field yang perlu diperbaiki.
- Jangan mensimulasikan deteksi meja dengan nomor acak. QR/NFC harus membawa ID meja yang nyata; jika tidak tersedia, gunakan input manual.
- Jangan meminta rating sebelum pelanggan merasakan makanan/layanan. Tautan Google Maps boleh tersedia sebagai pilihan umum jika URL bisnis telah disetel.

### 5.2 Katalog menu

**Tujuan:** membantu pelanggan menemukan makanan dan menambahkan item secepat mungkin.

- Header ringkas: nama kafe, nama pelanggan, nomor meja, tombol untuk mengedit nama/meja sebelum checkout, tautan kembali, dan akses ke status pesanan aktif.
- Jangan tampilkan logo/identitas platform MakanKuy di katalog. Tampilkan nama dan logo kafe dari konfigurasi kafe; jika logo belum diisi, tampilkan nama kafe sebagai teks.
- Search menu, filter kategori, dan pesan yang jelas untuk kondisi memuat, gagal memuat, tidak ada menu, atau hasil pencarian kosong.
- Susunan konten mengikuti referensi gambar sebagai pola informasi, bukan salinan visual: bagian **Teratas** berupa daftar kartu yang dapat digeser horizontal; bagian **Rekomendasi** berupa daftar kartu vertikal yang mudah discan.
- Kartu menampilkan foto menu jika tersedia, nama, harga, kategori atau deskripsi singkat, dan tombol tambah. Tampilkan rating produk hanya jika data rating produk benar-benar tersedia; jangan mengarang angka.
- Setelah tombol tambah ditekan, tombol menjadi kontrol jumlah atau menampilkan jumlah item yang dipilih. Jumlah harus sama dengan data keranjang.
- Bagian bawah katalog berisi akses ulasan Google Maps yang sama untuk semua pelanggan, jika tautannya sudah dikonfigurasi. Rating publik agregat hanya ditampilkan jika sumber dan nilainya nyata.
- Floating bottom bar muncul setelah keranjang berisi item dan menampilkan jumlah item serta total sementara; label tombol: **Lihat Keranjang**. Bar harus tetap dapat dipakai tanpa menutup konten penting.

### 5.3 Keranjang, kustomisasi produk, dan checkout

**Tujuan:** memberi pelanggan kesempatan memeriksa pesanan sebelum dikirim.

- Daftar item memperlihatkan nama, varian yang dipilih, catatan, harga satuan, jumlah, dan subtotal per item.
- Kuantitas dapat ditambah/dikurangi. Item dapat dihapus; keranjang kosong memiliki tombol kembali ke katalog.
- Opsi produk berasal dari konfigurasi menu, bukan pilihan global yang muncul pada semua produk. Contohnya ukuran, panas/dingin, tingkat pedas, topping, atau tingkat gula. Admin menentukan apakah opsi wajib, opsional, memiliki batas pilihan, dan menambah biaya.
- Catatan tambahan per item, misalnya “es sedikit saja”. Catatan bersifat opsional dan panjangnya dibatasi di server.
- Meja dan nama terlihat untuk memastikan pesanan benar. Meja tidak dapat diubah setelah order dikirim; jika salah, tampilkan jalur meminta bantuan staf.
- Rincian biaya: subtotal, pajak/biaya layanan hanya jika dikonfigurasi kafe, dan total akhir. Gunakan format Rupiah.
- Pilihan pembayaran hanya menampilkan metode yang aktif: QRIS dan/atau Bayar di Kasir (Cash/EDC). Semua metode bersifat bayar dulu: pesanan baru diproses dapur setelah lunas (lihat 11.3).
- Tombol utama menyesuaikan metode: **Bayar dengan QRIS** atau **Buat Pesanan & Bayar di Kasir**. Tampilkan ringkasan sebelum konfirmasi dan cegah pengiriman ganda saat tombol sedang diproses.
- Setelah pesanan dibuat, tampilkan nomor pesanan, batas waktu bayar, dan petunjuk sesuai metode: kode QRIS untuk pembayaran QRIS, atau instruksi menunjukkan nomor pesanan di kasir. Sediakan tombol untuk membuka pelacak status.
- Setelah status Lunas, tampilkan nota (lihat 5.6).

### 5.4 Status pesanan dan panggil pelayan

**Status internal yang disimpan:** baru, sedang disiapkan, siap, selesai, dibatalkan. Status pembayaran disimpan terpisah: menunggu pembayaran, lunas, gagal/kedaluwarsa, dibatalkan. Pesanan memperoleh status dapur "baru" hanya setelah pembayaran Lunas; sebelum itu pesanan tidak tampil di antrean dapur.

**Label untuk pelanggan:** Menunggu pembayaran, Pesanan diterima, Sedang disiapkan, Siap diambil/diantar, Selesai. Kafe memilih apakah status “siap” berarti diambil di counter atau diantar ke meja.

- Perubahan status dari dashboard tercermin pada halaman pelanggan secara berkala atau real-time. Mekanisme backend ditentukan pada tahap implementasi.
- Tampilkan perkiraan waktu tunggu hanya jika dihitung dari data persiapan atau dimasukkan staf. Jika tidak ada estimasi yang dapat dipercaya, jangan tampilkan angka perkiraan.
- Tombol **Panggil Pelayan** membuat permintaan bantuan yang terlihat oleh staf. Pelanggan menerima konfirmasi bahwa permintaan terkirim. Admin/staf dapat menandai permintaan diterima dan selesai.
- Batasi panggilan berulang dalam waktu singkat agar dashboard tidak dipenuhi permintaan duplikat.
- Dari katalog, pelanggan dapat membuka kembali halaman status untuk order yang masih aktif.

### 5.5 Rating dan masukan pelanggan

**Aturan alur yang disarankan:** rating internal dan komentar privat tersedia untuk semua pelanggan setelah pesanan siap/selesai; tautan Google Maps juga ditawarkan secara netral kepada semua pelanggan, terlepas dari rating internal. Rating tidak wajib dan tidak boleh menghalangi pelanggan menyelesaikan pesanan.

- Prompt muncul sebagai panel/pop-up yang mudah ditutup, bukan penghalang layar. Pelanggan boleh menjawab sekarang atau nanti.
- Rating internal 1–5 bintang disimpan bersama ID pesanan dan waktu. Komentar privat bersifat opsional dan hanya dapat dibaca akun admin/pemilik.
- Rating 1–3 ditandai untuk perhatian di dashboard; jangan mengubah hak akses atau pilihan Google Maps berdasarkan jumlah bintang.
- Tombol Google Maps membuka tautan resmi kafe agar pelanggan menulis ulasannya sendiri. Jangan menulis atau mengirim ulasan atas nama pelanggan, dan jangan memberi hadiah/diskon sebagai imbalan ulasan.
- Jangan mengirim komentar privat atau rating internal ke Google secara otomatis.

> **Perubahan penting dari catatan awal:** pola “rating rendah diarahkan ke formulir privat, rating tinggi diarahkan ke Google” sebaiknya tidak diterapkan. Google melarang pemilik usaha menghalangi ulasan negatif atau secara selektif meminta ulasan positif. Tampilkan opsi Google dan feedback privat secara setara kepada semua pelanggan; tetap prioritaskan rating 3 ke bawah untuk tindak lanjut internal. [Kebijakan konten Google Business Profile](https://support.google.com/business/answer/7400114?hl=id).

### 5.6 Nota pembayaran (struk digital)

**Tujuan:** memberi pelanggan bukti pesanan dan pembayaran setelah pesanan lunas.

- Nota tampil otomatis di halaman status begitu status pembayaran menjadi **Lunas**, dan dapat dibuka kembali lewat halaman status selama pelanggan memiliki token pesanannya (lihat 12.2).
- Tombol **Unduh Nota (PDF)** tersedia di halaman nota. Sebelum lunas, nota tidak ditampilkan dan tombol tidak aktif.
- Isi nota: logo dan nama kafe (dari konfigurasi kafe); alamat/kontak kafe jika diisi; nomor pesanan; tanggal dan waktu pembayaran (WITA); nama panggilan dan meja; daftar item dengan varian, catatan, jumlah, harga satuan, dan subtotal; subtotal, pajak/biaya layanan (hanya jika lebih dari 0), dan total akhir; metode pembayaran; label **LUNAS**; referensi pembayaran (ID transaksi Midtrans yang dipersingkat untuk QRIS, atau "Diterima kasir" untuk pembayaran kasir); kalimat penutup singkat.
- Semua isi nota diambil dari snapshot order di server (nama, harga, dan pilihan saat pesanan dibuat), bukan dihitung ulang di browser, sehingga nota tetap sama walau menu atau harga berubah kemudian.
- PDF dibuat di sisi klien dari data nota yang dikirim server, memakai library yang menyematkan font (rekomendasi: `@react-pdf/renderer`). Jangan memakai tangkapan layar HTML-ke-gambar karena hasilnya buram dan teksnya tidak bisa dipilih. Font PDF mengikuti 12.13 (Inter).
- Ukuran halaman: lebar 80 mm bergaya struk dengan tinggi menyesuaikan jumlah item. Jika tinggi dinamis menyulitkan, boleh memakai A6 yang bersambung otomatis ke halaman berikutnya; catat pilihan di `DECISIONS.md`.
- Nama file: `Nota-{nomor-pesanan}.pdf`, misalnya `Nota-MK-141126-001.pdf`.
- Selama Midtrans memakai mode Sandbox, nota wajib mencantumkan penanda "MODE UJI COBA — bukan bukti pembayaran sah". Penanda hilang otomatis ketika sistem berjalan dengan kunci produksi.
- Jika pesanan dibatalkan setelah lunas, nota menampilkan label **DIBATALKAN** dan catatan pengembalian dana (lihat 12.9).
- Akses nota hanya lewat token pesanan (12.2); nota tidak boleh dapat dibuka dengan menebak nomor pesanan. Staf/admin dapat membuka dan mengunduh nota yang sama dari kartu pesanan di dashboard.
- Kondisi batas: pembuatan PDF gagal (tampilkan pesan dan tombol coba lagi); data nota belum lengkap karena webhook belum masuk (tampilkan "Memverifikasi pembayaran..." lalu periksa ulang secara berkala).

## 6. Dashboard admin/kitchen

### 6.1 Live order management

Halaman utama berpusat pada tindakan staf berikutnya: pesanan baru yang harus diterima, pesanan yang sedang dibuat, dan pesanan siap diserahkan. Gunakan tiga kolom/kelompok status; pada layar kecil, tampilkan sebagai tab atau daftar bertumpuk. Hanya pesanan yang sudah Lunas yang masuk ke tiga kelompok ini. Pesanan bayar-di-kasir yang belum dibayar tampil di tab terpisah **Menunggu Pembayaran** dengan tombol **Tandai Lunas**; setelah ditandai, pesanan pindah ke kolom Baru.

Setiap kartu pesanan menampilkan:

- nomor pesanan, waktu masuk, nama pelanggan, dan meja;
- item, jumlah, opsi/varian, serta catatan dengan hierarki baca yang kuat;
- metode dan status pembayaran secara terpisah dari status dapur;
- total pesanan, jika relevan bagi staf;
- tombol tindakan sesuai status: mulai menyiapkan, tandai siap, selesaikan, atau batalkan dengan alasan;
- akses untuk membuka/mengunduh nota pesanan yang sudah lunas.

Pesanan baru harus muncul tanpa staf memuat ulang halaman. Sertakan indikator pesanan baru yang dapat dipahami tanpa mengandalkan warna saja. Tampilkan keadaan kosong, memuat, dan koneksi gagal dengan petunjuk tindakan.

### 6.2 Manajemen menu

- Tambah, ubah, arsipkan, dan atur ketersediaan produk.
- Field produk: nama, deskripsi, kategori, harga, foto, status tersedia/habis, tampil di Teratas, tampil di Rekomendasi, dan urutan tampilan.
- Kelola grup opsi/varian beserta pilihan, biaya tambahan, batas minimum/maksimum, dan status wajib/opsional.
- Perubahan harga/menu tidak boleh mengubah salinan item pada order lama. Simpan nama, harga, dan pilihan sebagai snapshot ketika pelanggan membuat order.

### 6.3 Rating dan feedback

- Kotak masuk berisi rating internal, komentar privat, waktu, order, dan status tindak lanjut.
- Sorot rating 1–3 untuk prioritas tindak lanjut; rating lain tetap tersedia untuk analisis adil.
- Filter tanggal, bintang, dan status tindak lanjut. Pemilik dapat menandai feedback sudah dibaca/ditangani dan menambahkan catatan internal yang tidak terlihat pelanggan.
- Ringkasan jumlah rating dan rata-rata harus dihitung dari data nyata, dengan rentang tanggal yang jelas. Jangan tampilkan tren/persentase jika data pembanding belum ada.
- Hanya pemilik/admin berwenang dapat membuka teks kritik privat.

### 6.4 Permintaan pelayan

Tampilkan meja, waktu, dan status permintaan. Staf dapat menerima, menandai selesai, dan melihat permintaan yang belum ditangani. Sertakan tanda jika permintaan yang sama masih aktif.

## 7. Data inti yang perlu disimpan

Model berikut bersifat konseptual; struktur tabel/database final mengikuti stack yang dipilih. Karena hanya ada satu kafe, tidak ada `cafe_id` atau pemisahan data antar kafe (lihat 12.5).

- **Pengaturan kafe (satu baris data):** nama tampilan (Makan Kuy), kode awalan nomor pesanan, logo, alamat/kontak contoh, zona waktu, URL Google Maps, aturan pajak/biaya, batas waktu bayar, serta pengaturan penyerahan dan estimasi.
- **Meja:** ID, kode publik untuk QR/NFC, label meja, status aktif.
- **Menu dan kategori:** nama, deskripsi, harga, foto, kategori, urutan, status ketersediaan, penanda Teratas/Rekomendasi.
- **Grup opsi dan pilihan:** nama opsi, aturan wajib/opsional, batas jumlah, nilai harga tambahan, status aktif.
- **Order:** nomor order, token akses pelanggan, pelanggan/nama panggilan, meja, waktu dibuat, status dapur, total dan ringkasan biaya, metode/status pembayaran, batas waktu bayar, waktu lunas, dan staf yang menandai lunas (untuk pembayaran kasir).
- **Percobaan pembayaran:** order, `order_id` Midtrans per percobaan, status, waktu, dan ringkasan notifikasi yang diterima.
- **Item order:** snapshot nama produk, harga saat pemesanan, jumlah, pilihan, catatan, subtotal.
- **Feedback:** order, rating internal, komentar privat, waktu, status tindak lanjut.
- **Panggilan pelayan:** order/meja, waktu, status, staf yang menangani.
- **Akun dan peran staf:** kredensial terkelola dengan aman, peran, status aktif.

## 8. Aturan penting dan kualitas pengalaman

- Backend adalah sumber kebenaran untuk harga, pajak, validitas meja, ketersediaan, status pembayaran, dan perubahan status pesanan. Jangan mempercayai nilai total dari browser.
- Draft keranjang boleh disimpan sementara di browser agar tidak hilang saat halaman berpindah; order yang sudah dikirim harus tersimpan di backend.
- Jangan menyimpan kata sandi atau informasi pembayaran sensitif di localStorage.
- Wajib responsif di ponsel dan tetap dapat dipakai dengan keyboard, label form yang jelas, fokus yang terlihat, dan kontras teks yang cukup.
- Sediakan status memuat, kosong, gagal, dan berhasil untuk halaman utama; setiap kegagalan memberi langkah berikutnya yang jelas.
- Tombol dan kontrol harus punya fungsi nyata. Jangan mempertahankan deteksi meja acak, angka rating rekaan, data order rekaan, atau animasi kasir sebagai pengganti fitur inti.
- Gaya visual mengikuti arahan pengguna: bersih, familiar, sederhana untuk orang awam, dan mengutamakan tujuan memesan. Gunakan contoh gambar sebagai referensi struktur katalog. Identitas visual sudah ditetapkan di 12.13 (nama Makan Kuy, proporsi warna putih/oranye/merah, font Inter). Animasi bersifat ringan dan hanya dipakai saat membantu memberi umpan balik.

## 9. Kondisi batas yang harus ditangani

- QR/NFC tidak valid, meja nonaktif, atau pelanggan membuka menu tanpa kode meja.
- Nama atau meja belum dipilih.
- Produk habis setelah masuk keranjang, harga/opsi berubah sebelum konfirmasi, atau server gagal di tengah pengiriman order.
- Keranjang kosong, opsi wajib belum dipilih, atau catatan terlalu panjang.
- Pelanggan menekan konfirmasi berkali-kali atau koneksi putus setelah order dibuat.
- Pembayaran masih menunggu verifikasi, gagal, atau dibatalkan.
- Order dibatalkan staf; pelanggan diberi alasan dan langkah berikutnya.
- Feedback dikirim dua kali, koneksi putus, atau pelanggan memilih menutup prompt.
- Dashboard tidak tersambung; tandai data terakhir diperbarui dan sediakan coba lagi.
- Pesanan tidak dibayar sampai batas waktu: status kedaluwarsa, tidak masuk dapur, dan pelanggan diberi jalan untuk membuat pesanan ulang.
- Pelanggan sudah membayar tetapi webhook terlambat atau tidak masuk: halaman menampilkan "Memverifikasi pembayaran..." dan server memeriksa ulang status transaksi ke Midtrans sebagai cadangan.
- Staf menandai lunas pesanan kasir yang sudah kedaluwarsa: ditolak dengan pesan jelas, dan pelanggan diminta membuat pesanan ulang.
- Pesanan dibatalkan setelah lunas: nota berlabel dibatalkan dan pengembalian dana dicatat (lihat 12.9).
- Pembuatan PDF nota gagal atau terputus: tampilkan pesan dan tombol coba lagi tanpa kehilangan nota.

## 10. Kriteria penerimaan produk

1. Tautan QR meja mengisi kafe/meja yang benar; meja tidak dibuat secara acak dan meja yang dikirim tervalidasi.
2. Pelanggan bisa mencari, memfilter, melihat Teratas secara horizontal, melihat Rekomendasi secara vertikal, menambahkan item, dan mempertahankan jumlah yang benar.
3. Opsi produk hanya muncul sesuai konfigurasi produk; keranjang menampilkan harga dan jumlah yang sesuai.
4. Pelanggan dapat mengubah/menghapus item, memilih metode pembayaran yang aktif, melihat rincian biaya, dan menerima nomor pesanan setelah konfirmasi berhasil.
5. Halaman status menunjukkan transisi status yang dilakukan staf dan memungkinkan order aktif dibuka kembali.
6. Panggilan pelayan terlihat di dashboard dan dapat ditandai selesai.
7. Dashboard dapat memindahkan order dari baru ke sedang disiapkan, siap, dan selesai; perubahan terlihat oleh pelanggan.
8. Admin dapat mengelola produk, opsi, kategori, harga, dan ketersediaan; order lama tetap menyimpan harga/nama saat transaksi.
9. Pelanggan dapat mengirim rating/komentar privat secara sukarela; komentar hanya tampak bagi admin. Rating 1–3 dapat difilter/disorot.
10. Tautan Google Maps dan masukan privat sama-sama tersedia untuk semua rating. Tidak ada hadiah, kewajiban, atau penyaringan untuk hanya meminta review positif.
11. Semua layar utama nyaman dipakai di ponsel, dapat dinavigasi dengan keyboard, dan memiliki kondisi kosong/error/loading yang jelas.
12. Pesanan tidak masuk antrean dapur sebelum status pembayaran Lunas, baik QRIS maupun kasir; pesanan yang tidak dibayar menjadi kedaluwarsa sesuai batas waktu.
13. Setelah Lunas, nota tampil dan dapat diunduh sebagai PDF dengan isi sesuai 5.6; nota tidak dapat dibuka tanpa token pesanan.
14. Webhook Midtrans dengan signature tidak valid ditolak, dan notifikasi ganda tidak mengubah data dua kali.
15. Nama kafe, logo, alamat, pajak, batas waktu bayar, dan URL Google Maps dibaca dari pengaturan kafe di database sehingga admin dapat mengubahnya tanpa mengubah kode; staf tidak dapat membuka atau mengubah data khusus admin (rating, komentar privat, pengaturan).
16. Setiap halaman di 5.0 punya URL sendiri dan dapat dibuka langsung, di-refresh, serta dinavigasi dengan tombol kembali; `/admin/*` tidak dapat dibuka tanpa login, dan halaman khusus admin tidak dapat dibuka staf.



## 11. Keputusan yang ditetapkan

Semua keputusan di bawah sudah final untuk MVP. Programmer tidak perlu menebak ulang; jika ada yang perlu diubah, ubah di bagian ini terlebih dahulu.

### 11.1 Backend dan hosting

**Keputusan:** Supabase (Postgres, Auth, Realtime, dan Edge Functions).

**Alasan:**
- Data pesanan, item, opsi menu, dan snapshot harga bersifat relasional, sehingga cocok dengan Postgres.
- Login admin/staf dan hak akses per peran sudah tersedia lewat Auth dan Row Level Security.
- Realtime membuat dashboard "live" bisa dibangun tanpa server sendiri.
- Edge Functions dipakai untuk logika yang tidak boleh berjalan di browser, yaitu penghitungan total dan komunikasi dengan Midtrans.

**Ketentuan implementasi:**
- Halaman pelanggan memakai polling setiap 5–10 detik sebagai cadangan jika koneksi realtime bermasalah.
- Harga akhir, pajak, validitas meja, dan ketersediaan selalu dihitung di server (lihat bagian 8).

### 11.2 Pembayaran QRIS

**Keputusan:** Midtrans, dijalankan dalam mode **Sandbox** untuk MVP/simulasi.

**Alasan:**
- Status pembayaran dikonfirmasi otomatis oleh gateway sehingga staf tidak perlu memeriksa mutasi satu per satu.
- Alur nyata (buat transaksi, bayar, notifikasi, perubahan status) dapat didemokan tanpa dana sungguhan.
- Karena proyek ini simulasi, mode Sandbox cukup. Peralihan ke produksi hanya perlu mengganti kunci API dan menyelesaikan proses pendaftaran usaha di Midtrans bila kelak dipakai kafe sungguhan.

**Ketentuan implementasi:**
- Server Key Midtrans hanya disimpan di server (secret Edge Function), tidak boleh ada di kode browser, `localStorage`, atau repositori publik. Browser hanya menerima token/URL pembayaran dari server.
- Pembuatan transaksi dilakukan server dengan `order_id` dan `gross_amount` yang dihitung server, bukan dari nilai yang dikirim browser.
- Midtrans mengirim notifikasi HTTP (webhook) ke endpoint server. Server wajib memverifikasi `signature_key` sebelum mengubah status, dan menyamakan `order_id` serta nominal dengan data order di database.
- Pemrosesan webhook harus idempoten karena notifikasi bisa terkirim lebih dari sekali.
- Pemetaan status percobaan pembayaran (sesuaikan dengan dokumentasi Midtrans yang berlaku saat implementasi):

| Status dari Midtrans | Status percobaan |
|---|---|
| `pending` | Menunggu pembayaran |
| `settlement` (atau `capture`) | Lunas |
| `deny`, `cancel`, `expire`, `failure` | Gagal/kedaluwarsa |

- Kegagalan/kedaluwarsa satu percobaan QRIS tidak menutup order. Order tetap menunggu pembayaran sampai tenggat order sendiri agar pelanggan dapat mencoba lagi dengan `order_id` Midtrans baru.
- Jika webhook atau GET Status yang terverifikasi menyatakan `settlement`/`capture`, pembayaran menang atas kedaluwarsa lokal: order QRIS boleh berubah dari Kedaluwarsa menjadi Lunas dan masuk kolom Baru. Status Lunas tidak boleh diturunkan oleh notifikasi berikutnya.

- Status "Lunas" hanya muncul setelah webhook terverifikasi, tidak pernah berdasarkan klaim dari halaman pelanggan.
- Pesanan QRIS baru masuk ke antrean dapur setelah status pembayaran **Lunas**.
- Endpoint webhook harus dapat diakses dari internet (URL Edge Function sudah publik). Pengujian lokal memerlukan tunnel dan URL notifikasi didaftarkan di dasbor Sandbox Midtrans.
- Halaman pelanggan menangani kondisi: menunggu pembayaran, gagal, kedaluwarsa, dan pelanggan menutup halaman sebelum membayar (pesanan bisa dibuka kembali dari halaman status, dengan opsi mengulang pembayaran atau beralih ke bayar di kasir jika aktif).
- Metode bayar di kasir tetap tersedia sesuai 11.3.
- MVP memakai satu set kunci Sandbox milik proyek ini (simulasi, tanpa dana sungguhan).

### 11.3 Alur pembayaran (bayar dulu)

**Keputusan:** pelanggan wajib membayar sebelum pesanan diproses, untuk semua metode. Tidak ada opsi memasukkan pesanan ke dapur sebelum lunas.

**Alasan:** pelanggan tidak login, sehingga pesanan fiktif atau iseng harus dicegah dengan pembayaran di muka.

**Ketentuan implementasi:**
- Pesanan dibuat dengan status pembayaran "Menunggu pembayaran" dan belum tampil di antrean dapur.
- QRIS: status menjadi Lunas setelah webhook atau GET Status Midtrans terverifikasi (lihat 11.2), termasuk jika konfirmasi sukses tiba setelah tenggat lokal.
- Bayar di kasir: pelanggan menunjukkan nomor pesanan di kasir dan membayar (cash/EDC), lalu staf menandai **Lunas** dari tab Menunggu Pembayaran (lihat 6.1). Aksi ini mencatat staf dan waktunya.
- Batas waktu bayar bawaan 15 menit, dapat diatur di pengaturan kafe, berlaku untuk QRIS dan kasir. Lewat batas itu order menjadi Kedaluwarsa. Pengecualian hanya untuk QRIS: status sukses terverifikasi dari Midtrans tetap melunasi order; staf tetap tidak dapat melunasi order kasir yang sudah kedaluwarsa.
- Setelah Lunas: pesanan masuk kolom Baru, nota tampil (lihat 5.6), dan pelanggan melihat "Pesanan diterima".
- Pesanan yang belum dibayar tetap dihitung dalam batas 3 pesanan aktif per meja agar tab Menunggu Pembayaran tidak dibanjiri (lihat 12.8).
- Status pembayaran tetap terpisah dari status dapur.

### 11.4 Aturan meja

**Keputusan:** pelanggan boleh mengganti meja sebelum pesanan dikirim; terkunci setelah dikirim.

**Alasan:** pelanggan yang salah scan atau berpindah tempat tidak terhambat, sedangkan data order tetap konsisten untuk dapur.

**Ketentuan implementasi:**
- Perubahan meja sebelum kirim tetap divalidasi server terhadap daftar meja aktif.
- Setelah order terkirim, koreksi meja hanya lewat staf (sesuai 5.3).

### 11.5 Penyerahan pesanan

**Keputusan:** diantar ke meja sebagai default, dengan satu pengaturan kafe untuk mengubahnya menjadi ambil di counter.

**Alasan:** konsep QR di meja secara alami mengarah ke pesanan yang diantar, dan pengaturan tunggal membuat sistem tetap cocok untuk kafe tanpa pelayan.

**Ketentuan implementasi:**
- Label status "siap" mengikuti pengaturan: "Siap diantar" atau "Siap diambil di counter".

### 11.6 Google Maps

**Keputusan:** URL disimpan sebagai field di pengaturan kafe.

**Alasan:** URL profil bisnis bergantung pada kafe yang memakai sistem, sehingga tidak boleh ditanam di kode.

**Ketentuan implementasi:**
- Jika field kosong, tombol review Google Maps disembunyikan.
- Untuk demo, boleh diisi tautan contoh. Tautan demo tidak dianggap sebagai profil bisnis resmi.
- Aturan netralitas di bagian 5.5 tetap berlaku.

### 11.7 Pajak dan biaya layanan

**Keputusan:** tersedia sebagai konfigurasi persentase, dengan nilai awal 0% (nonaktif).

**Alasan:** total pesanan tetap sederhana untuk MVP, tetapi struktur data sudah siap bila kafe perlu memungut pajak. Besaran pajak restoran ditetapkan pemerintah daerah, jadi nilainya harus mengikuti aturan daerah kafe yang bersangkutan.

**Ketentuan implementasi:**
- Perhitungan dilakukan di server.
- Rincian biaya pelanggan hanya menampilkan baris pajak/biaya layanan jika nilainya lebih dari 0.
- Nilai yang dikirim ke Midtrans harus sama dengan total akhir hasil hitungan server.

### 11.8 Data menu

**Keputusan:** 15–20 item data contoh sebagai seed awal ke database, lalu dikelola lewat dashboard admin.

**Alasan:** data contoh membuat semua fitur dapat diuji tanpa bergantung pada kafe mitra, dan seed ke database menjaga aturan bahwa data tidak ditanam di HTML.

**Ketentuan implementasi:**
- Isi seed: 3–4 kategori, beberapa item Teratas dan Rekomendasi, serta 2–3 item dengan grup opsi (misalnya ukuran, panas/dingin, topping).
- Sertakan setidaknya satu item berstatus habis dan satu item dengan opsi wajib agar kondisi batas di bagian 9 dapat diuji.
- Data dari `menu.html` yang sudah ada boleh dipakai sebagai sumber seed, tetapi tidak dibaca langsung dari HTML saat aplikasi berjalan.

### 11.9 Perkiraan waktu tunggu

**Keputusan:** disembunyikan untuk MVP.

**Alasan:** belum ada data durasi persiapan yang dapat dipercaya, dan bagian 5.4 melarang menampilkan angka yang tidak berdasar.

**Ketentuan implementasi:**
- Pengembangan lanjutan: field durasi standar per kategori/menu yang diisi admin. Jika kosong, estimasi tetap disembunyikan.

### Ringkasan keputusan

| # | Keputusan | Ditetapkan |
|---|---|---|
| 1 | Backend | Supabase (Postgres, Auth, Realtime, Edge Functions); polling sebagai cadangan |
| 2 | QRIS | Midtrans (Sandbox), status Lunas hanya dari webhook terverifikasi |
| 3 | Alur pembayaran | Bayar dulu untuk semua metode; QRIS otomatis, kasir ditandai lunas oleh staf; batas 15 menit |
| 4 | Aturan meja | Bisa ganti sebelum kirim, terkunci sesudahnya |
| 5 | Penyerahan | Diantar ke meja, bisa diubah ke counter di pengaturan |
| 6 | Google Maps | Field konfigurasi; kosong berarti tombol tersembunyi |
| 7 | Pajak | Persentase terkonfigurasi, default 0% |
| 8 | Data menu | 15–20 item seed, dikelola lewat admin |
| 9 | Estimasi waktu | Disembunyikan |

## 12. Keputusan teknis tambahan

Bagian ini melengkapi bagian 11 dan sama mengikatnya. Jika ada hal yang tidak tertulis di plan, ikuti aturan di bagian 14.

### 12.1 Frontend dan hosting

**Keputusan:** situs multi-halaman (lihat 5.0) dibangun dengan React + Vite + TypeScript dan React Router, di-host di Vercel atau Netlify.

**Alasan:** keranjang, opsi produk, dashboard realtime, dan pembuatan nota PDF berbasis komponen dan state, sehingga lebih rapi dibanding HTML statis. Dengan routing, setiap halaman tetap punya URL sendiri. `index.html` dan `menu.html` yang ada dipakai sebagai referensi struktur dan semantik form, bukan sebagai basis kode.

**Ketentuan implementasi:**
- Ini bukan one page: dilarang menumpuk halaman-halaman di 5.0 menjadi satu layar yang digulir, atau satu halaman yang berganti isi tanpa mengganti URL.
- Hosting wajib dikonfigurasi agar semua URL dapat dibuka langsung dan di-refresh (aturan rewrite ke `index.html`: `vercel.json` untuk Vercel atau `_redirects` untuk Netlify).
- Setiap halaman memiliki judul tab (`<title>`) sendiri.
- Pustaka styling bebas dipilih; warna lewat CSS variables (lihat 12.13). Pilihan dicatat di `DECISIONS.md`.

### 12.2 Akses halaman status dan nota

**Keputusan:** token acak (UUID v4) per pesanan.

**Alasan:** pelanggan tidak punya akun, dan nomor pesanan yang berurutan mudah ditebak orang lain.

**Ketentuan implementasi:**
- Token dibuat server saat pesanan dibuat, disimpan di browser pelanggan, dan menjadi bagian URL `/status/{token}`.
- Pelanggan tidak membaca tabel secara langsung. Data status dan nota diambil lewat fungsi server yang memeriksa token.
- Nomor pesanan tetap ditampilkan kepada pelanggan dan staf, tetapi bukan kunci akses.
- Token tidak dicetak di nota.

### 12.3 URL QR dan kode meja

**Keputusan:** `/m/{kode-acak}`.

**Ketentuan implementasi:**
- `kode-acak` terdiri dari 8 karakter huruf kecil dan angka (tanpa karakter yang mudah tertukar seperti `0/o` dan `1/l`), disimpan sebagai kode publik meja dan unik.
- Pelanggan melihat label meja (misalnya "Meja 5"), bukan kodenya.
- Admin dapat membuat ulang kode meja jika QR bocor atau perlu dicetak ulang (di `/admin/pengaturan`).
- `/` tanpa kode membuka halaman awal dengan pemilih meja manual yang divalidasi server (sesuai 5.1).

### 12.4 Akun staf dan hak akses

**Keputusan:** Supabase Auth dengan email dan kata sandi; pendaftaran publik dimatikan.

**Ketentuan implementasi:**
- Admin pertama dibuat manual (dasbor Supabase atau skrip seed). Admin lalu membuat akun staf.
- Setiap akun memiliki satu peran (admin atau staf) pada tabel profil.
- Hak akses ditegakkan di database lewat Row Level Security, bukan hanya dengan menyembunyikan tombol.

| Aksi | Admin/Pemilik | Staf |
|---|---|---|
| Lihat dan ubah status pesanan | Ya | Ya |
| Tandai lunas (kasir) | Ya | Ya |
| Tangani panggilan pelayan | Ya | Ya |
| Ubah ketersediaan menu (habis/tersedia) | Ya | Ya |
| Ubah menu, harga, dan opsi | Ya | Tidak |
| Baca rating dan komentar privat | Ya | Tidak |
| Kelola akun staf dan pengaturan kafe | Ya | Tidak |

### 12.5 Ruang lingkup: satu kafe simulasi

**Keputusan:** sistem dibangun untuk satu kafe fiktif bernama **Makan Kuy**. Tidak ada fitur multi-kafe.

**Alasan:** kafe yang akan memakai sistem belum ditentukan, sehingga fitur multi-kafe hanya menambah kerumitan tanpa kebutuhan nyata saat ini.

**Ketentuan implementasi:**
- Tidak ada `cafe_id`, slug kafe, pemisahan data antar kafe, halaman super-admin, atau kafe kedua di data seed.
- Data kafe disimpan sebagai satu baris pengaturan di database (nama tampilan, kode awalan nomor pesanan, logo, alamat/kontak contoh, zona waktu, URL Google Maps, pajak/biaya, batas waktu bayar, pengaturan penyerahan) dan diedit admin lewat `/admin/pengaturan`. Jangan menanam nilai-nilai ini di kode.
- Semua data adalah data simulasi: alamat/kontak diisi data contoh yang jelas fiktif atau dikosongkan (nota tidak menampilkan baris kosong), URL Google Maps boleh tautan contoh (lihat 11.6), dan pembayaran memakai Midtrans Sandbox (lihat 11.2).
- Jika kelak ada kafe sungguhan, itu menjadi pekerjaan terpisah di luar plan ini. Jangan menambah kerumitan untuk keperluan tersebut sekarang.

### 12.6 Aturan tambahan QRIS (Midtrans)

- **Batas waktu bayar:** 15 menit sejak pesanan dibuat (dapat diatur di pengaturan kafe), lalu pesanan menjadi kedaluwarsa.
- **Percobaan ulang:** Midtrans tidak menerima `order_id` yang sama dua kali. Setiap percobaan memakai `order_id` Midtrans sendiri (misalnya `MK-141126-001-1`, `MK-141126-001-2`) yang disimpan di tabel percobaan pembayaran dan terhubung ke satu pesanan. Hanya satu percobaan boleh aktif pada satu waktu.
- Status gagal/kedaluwarsa berlaku pada percobaan; order tetap menunggu pembayaran sampai tenggatnya agar percobaan berikutnya dapat dibuat. Status Midtrans sukses yang terverifikasi melunasi order meskipun status lokalnya sudah Kedaluwarsa.
- Pengecekan cadangan ke GET Status dibatasi satu kali per order setiap 10 detik dan batasnya ditegakkan secara atomik di database.
- **Pembatalan dan refund:** mode Sandbox hanya mencatat. Pesanan lunas yang dibatalkan diberi status pembayaran "Perlu dikembalikan" untuk ditangani manual. Refund otomatis adalah pengembangan lanjutan.

### 12.7 Nomor pesanan

**Format:** `{AWALAN}-{DDMMYY}-{NNN}`, misalnya `MK-141126-001`.

**Ketentuan implementasi:**
- Awalan tetap `MK` (Makan Kuy), disimpan di pengaturan kafe. Tanggal memakai zona waktu kafe, urutan reset tiap hari, tiga digit (empat digit jika lewat 999).
- Dibuat server secara atomik dan unik, saat pesanan dibuat. Nomor pesanan yang kedaluwarsa tidak dipakai ulang.

### 12.8 Batas anti-spam

- Panggil Pelayan: jeda 2 menit per meja, dan permintaan yang masih aktif tidak digandakan.
- Pesanan aktif per meja: maksimal 3, termasuk yang menunggu pembayaran.
- Catatan per item maksimal 140 karakter; komentar feedback maksimal 500 karakter.
- Semua batas ditegakkan di server.

### 12.9 Pembatalan pesanan

- Staf dapat membatalkan sampai status "siap". Setelah "selesai" tidak dapat dibatalkan.
- Alasan wajib dipilih dari daftar (stok habis, salah pesanan, pembayaran bermasalah, lainnya) dengan kolom teks opsional.
- Jika pesanan sudah lunas, status pembayaran menjadi "Perlu dikembalikan" dan nota berlabel **DIBATALKAN**.
- Pelanggan melihat alasan dan langkah berikutnya (sesuai bagian 9).

### 12.10 Foto menu

- Disimpan di Supabase Storage pada bucket khusus foto menu: dapat dibaca publik, hanya admin yang dapat mengunggah atau menghapus.
- Maksimal 2 MB per foto; format JPG, PNG, atau WebP; ukuran diperkecil di sisi klien sebelum unggah.
- Foto bersifat opsional. Kartu tanpa foto memakai tampilan pengganti (inisial atau ikon).

### 12.11 Zona waktu, mata uang, dan bahasa

- Zona waktu kafe bawaan `Asia/Makassar` (WITA), disimpan di pengaturan kafe. Semua timestamp di database memakai UTC dan dikonversi saat ditampilkan.
- Rupiah disimpan sebagai bilangan bulat (tanpa desimal) dan ditampilkan seperti `Rp 25.000`.
- Seluruh teks antarmuka berbahasa Indonesia, disimpan dalam berkas teks terpisah agar mudah diterjemahkan nanti.

### 12.12 Waktu prompt rating

- Prompt muncul saat status pesanan menjadi "selesai".
- Jika ditutup, prompt muncul satu kali lagi saat pelanggan membuka halaman status, lalu tidak muncul lagi.

### 12.13 Identitas visual bawaan

- **Nama:** aplikasi bernama MakanKuy; kafe simulasi bernama **Makan Kuy** (awalan nomor pesanan `MK`). Belum ada logo: tampilkan nama kafe sebagai teks sampai logo diunggah.
- **Proporsi warna** (luas permukaan visual): putih 85%, oranye 10%, merah 5%. Porsi putih mencakup latar putih beserta netral untuk teks dan garis.

| Peran | Porsi | Nilai awal | Dipakai untuk |
|---|---|---|---|
| Putih dan netral | 85% | latar `#FFFFFF`, teks `#1F2937`, teks sekunder `#4B5563`, garis `#E5E7EB` | latar halaman, kartu, teks, ruang kosong |
| Oranye | 10% | aksen `#F97316`, tombol dan teks oranye `#C2410C` | tombol utama, ikon aktif, harga, penanda pilihan |
| Merah | 5% | `#DC2626` | kesalahan, hapus/batal, penanda "habis", sorotan rating 1–3 |

- Nilai di atas adalah nilai awal. Kontras teks terhadap latar wajib minimal 4.5:1 (WCAG AA); agent memverifikasinya dengan alat pemeriksa kontras sebelum menetapkan nilai akhir dan mencatat penyesuaian di `DECISIONS.md`.
- Warna didefinisikan sebagai CSS variables (misalnya `--color-bg`, `--color-text`, `--color-orange`, `--color-orange-strong`, `--color-red`) di satu berkas tema. Tidak ada pengaturan warna di dashboard untuk MVP.
- Warna tidak boleh menjadi satu-satunya penanda status (sesuai bagian 6.1 dan 8).
- **Font:** satu keluarga, **Inter** (sans-serif sumber terbuka berlisensi SIL OFL, dipakai luas secara internasional). Bobot 400, 500, 600, 700. Dimuat dari paket lokal (`@fontsource/inter`) agar tidak bergantung CDN dan dapat disematkan ke PDF nota. Angka harga memakai `font-variant-numeric: tabular-nums`. Cadangan: `system-ui, sans-serif`.
- **Nada bahasa:** santai tapi sopan. Pelanggan disapa dengan "kamu"; dashboard memakai kalimat netral tanpa kata ganti.

## 13. Urutan pembangunan dan definisi selesai

Setiap tahap baru dimulai setelah ceklis tahap sebelumnya lolos. Hasil ceklis dicatat di `docs/PROGRES.md`. Nomor kriteria merujuk ke bagian 10. Setiap halaman yang dibangun harus memakai URL sesuai 5.0.

1. **Fondasi:** proyek Supabase, skema data, Row Level Security berdasarkan peran, seed satu kafe (Makan Kuy), akun contoh, akun Sandbox Midtrans, kerangka halaman dan routing sesuai 5.0 (isi boleh masih kosong), struktur repo (bagian 14). *Selesai jika:* seed tampil; staf tidak dapat membaca data khusus admin (rating, komentar privat, pengaturan); semua URL di 5.0 dapat dibuka, termasuk setelah refresh; `.env.example` ada.
2. **Sesi pelanggan dan katalog:** tautan QR, validasi meja, pencarian/kategori, Teratas/Rekomendasi, keranjang, dan tema visual (12.13). *Selesai jika:* kriteria 1–3 lolos.
3. **Checkout bayar-dulu:** pembuatan pesanan, token akses, QRIS Midtrans Sandbox beserta webhook, halaman status, dan nota PDF. *Selesai jika:* kriteria 4, 13, dan 14 lolos dan satu pembayaran Sandbox berhasil dari awal sampai webhook dan nota (jalur kasir boleh disimulasikan lewat SQL sampai tahap 4).
4. **Dashboard dapur dan kasir:** tiga kolom status, tab Menunggu Pembayaran, tandai lunas, sinkronisasi realtime. *Selesai jika:* kriteria 5, 7, dan 12 lolos.
5. **Manajemen menu/opsi dan panggil pelayan.** *Selesai jika:* kriteria 6 dan 8 lolos.
6. **Rating privat, dashboard feedback, dan tautan Google Maps netral.** *Selesai jika:* kriteria 9 dan 10 lolos.
7. **Penyempurnaan:** keadaan gagal/kosong/loading, tampilan ponsel, aksesibilitas, kontrol akses admin, dan uji ulang hak akses admin dan staf. *Selesai jika:* kriteria 11, 15, dan 16 lolos.

## 14. Aturan kerja untuk AI agent

### 14.1 Struktur repo dan konvensi

- Folder: `/web` (React), `/supabase` (migrasi SQL, Edge Functions, seed), `/docs` (plan ini, `DECISIONS.md`, `PROGRES.md`).
- Branch `main` ditambah satu branch per tahap (`tahap-1`, `tahap-2`, dan seterusnya). Pesan commit memakai Conventional Commits (`feat:`, `fix:`, `docs:`).
- `.env.example` berisi nama variabel tanpa nilai. Server Key Midtrans hanya menjadi secret Edge Function dan tidak pernah berada di `/web` atau di repositori.

### 14.2 Kapan bertanya dan kapan memutuskan

- **Bertanya dulu** untuk hal yang sulit dibatalkan atau mengubah keputusan di bagian 11 dan 12: skema data inti, keamanan, dan uang.
- **Memutuskan sendiri** untuk hal kecil yang tidak tertulis: pilih opsi paling sederhana, catat di `DECISIONS.md` (apa, kenapa, tanggal), lalu lanjut.
- Jangan menambah fitur di luar plan atau mengubah keputusan di bagian 11 dan 12 tanpa persetujuan.

### 14.3 Data uji

- Kafe Makan Kuy: 10 meja (Meja 1–10) dengan satu meja nonaktif untuk menguji kondisi batas; akun `admin@contoh.test` dan `staf@contoh.test`.
- Kata sandi akun uji hanya ada di `.env` lokal dan tidak masuk repositori.
- Seed menu mengikuti 11.8. Tambahkan beberapa pesanan contoh dengan status berbeda (termasuk satu yang menunggu pembayaran kasir) agar dashboard tidak kosong saat diuji.
