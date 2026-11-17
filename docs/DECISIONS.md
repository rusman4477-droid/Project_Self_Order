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

