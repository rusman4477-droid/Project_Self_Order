# Setup login dashboard Makan Kuy

## Konfigurasi Supabase

1. Pada Supabase lokal, `supabase/config.toml` sudah menetapkan `auth.enable_signup = false`. Restart Supabase lokal agar konfigurasi diterapkan.
2. Pada project Supabase hosted, buka **Authentication** lalu **Settings** atau **Sign-in**. Matikan opsi pendaftaran pengguna baru. Pengguna yang sudah dibuat tetap dapat login.
3. Buat akun admin pertama secara manual lewat **Authentication > Users**. Jangan mengaktifkan pendaftaran publik untuk membuat akun.
4. Tetapkan peran akun tersebut lewat SQL Editor. Ganti alamat email contoh dengan alamat akun admin yang sudah dibuat:

   ```sql
   INSERT INTO public.staff_profiles (user_id, role, is_active)
   SELECT id, 'admin', true
   FROM auth.users
   WHERE email = 'admin@contoh.test'
   ON CONFLICT (user_id)
   DO UPDATE SET role = 'admin', is_active = true;
   ```

5. Setelah Prompt 7.1 tersedia, buat dan kelola akun staf dari `/admin/pengaturan` menggunakan akun admin. Edge Function `manage-staff` memeriksa peran admin sebelum memakai service role; setiap akun baru hanya mendapat peran staf.
6. Deploy fungsi ke project hosted dengan `supabase functions deploy manage-staff`. Pastikan secret bawaan `SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` tersedia untuk Edge Function. Jangan menaruh service-role key di frontend atau repo.
7. Sediakan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` di `web/.env` lokal. Atur `VITE_PUBLIC_URL` ke origin situs tanpa path, misalnya `https://kafe.example`, agar QR meja membuka URL `/m/{kode}` yang benar.

Sesi Auth disimpan di `sessionStorage`, bukan `localStorage`. Sesi tetap tersedia saat halaman dimuat ulang dalam tab yang sama dan dihapus saat tab ditutup.

## Pemeriksaan manual

1. Login menggunakan akun admin, buka `/admin`, `/admin/pelayan`, `/admin/menu`, `/admin/feedback`, dan `/admin/pengaturan`; semua rute harus menampilkan shell dashboard.
2. Keluar, lalu login menggunakan akun staf. Buka `/admin/menu`, `/admin`, dan `/admin/pelayan`; akses harus diizinkan.
3. Sebagai staf, buka langsung `/admin/feedback` dan `/admin/pengaturan`. Halaman harus menampilkan **Tidak punya akses** dan tidak memuat data privat.
4. Uji ulang kebijakan database dengan `supabase/tests/rls.sql` dan `supabase/tests/admin_settings.sql` pada database lokal. Tes pengaturan memeriksa metode pembayaran dan validitas kode meja lama setelah regenerasi. Jalankan hanya pada database lokal pengujian karena berkas memakai fixture transaksional.
5. Pastikan tombol **Keluar** mengakhiri sesi. Refresh halaman dashboard setelah login untuk memastikan sesi tab yang sama dipulihkan.
6. Bandingkan angka navigasi menunggu bayar, pesanan baru, dan panggilan aktif dengan data lokal. Perubahan data harus memperbarui angka melalui Realtime atau paling lambat melalui polling cadangan.
7. Di `/admin/pengaturan`, buat akun staf, atur ulang kata sandi, lalu nonaktifkan akun uji. Pastikan akses staf langsung ke `/admin/pengaturan` ditolak.
8. Unduh QR aktif dan pindai dengan perangkat lain; pastikan membuka meja yang benar. Setelah kode dibuat ulang, pindai QR lama dan pastikan kode tidak lagi lolos validasi.

Jika project hosted digunakan, akun admin awal dan langkah dashboard Supabase harus disiapkan terpisah dari konfigurasi Supabase lokal.
