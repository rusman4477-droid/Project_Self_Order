# Catatan Keputusan

## 18 November 2026

- **Styling:** menggunakan CSS biasa tanpa pustaka styling tambahan. Kerangka tetap ringan dan tidak menetapkan tema visual sebelum tahap yang membangunnya.
- **Font:** memuat Inter secara lokal melalui `@fontsource/inter`, sesuai identitas visual pada plan dan tanpa ketergantungan CDN.
- **Ikon:** tidak menambahkan pustaka ikon karena halaman kerangka belum memerlukan ikon.
- **Routing:** menggunakan React Router dengan satu kerangka untuk setiap halaman pada tabel 5.0. `/` dan `/m/:kode` memakai halaman awal yang sama.
- **Hosting:** menyiapkan rewrite untuk Vercel dan Netlify agar URL aplikasi diarahkan ke `index.html`.
- **Secret backend:** nama `SUPABASE_SERVICE_ROLE_KEY` dan `MIDTRANS_SERVER_KEY` hanya dicantumkan sebagai secret Edge Function di contoh lingkungan Supabase. Tidak ada nilainya di repositori.
- **Advisory dependensi:** mempertahankan Vite 8 dan mencatat advisory high pada dependensi development `picomatch`; `npm audit fix` tidak menemukan perbaikan kompatibel, dan downgrade mayor tidak disetujui. Audit dependensi produksi tetap bersih.

