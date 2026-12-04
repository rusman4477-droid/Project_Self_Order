# Makan Kuy

Makan Kuy adalah aplikasi pemesanan mandiri untuk satu kafe simulasi di Tarakan. Web memakai React, Vite, TypeScript, dan React Router. Backend memakai Supabase Postgres, Auth, Realtime, Storage, dan Edge Functions.

## Prasyarat

- Node.js dan npm
- Docker Desktop dan Supabase CLI untuk backend lokal
- Akun Supabase untuk deploy backend
- Akun Midtrans Sandbox hanya untuk menguji pembayaran QRIS

## Menjalankan secara lokal

Jalankan Supabase dari direktori repo:

```powershell
supabase start
supabase status
```

Untuk membuat ulang database lokal dari migrasi dan seed, jalankan:

```powershell
supabase db reset
```

Perintah tersebut menghapus isi database lokal, lalu menerapkan migrasi dan seed yang tercantum di `supabase/config.toml`. Jangan jalankan reset pada project hosted atau database yang berisi data yang perlu dipertahankan. Untuk menerapkan migrasi yang belum dijalankan tanpa reset, gunakan `supabase migration up` pada project lokal.

Salin contoh variabel web, lalu sesuaikan dengan keluaran `supabase status`:

```powershell
Copy-Item web\.env.example web\.env.local
```

Variabel web:

| Nama | Kegunaan |
|---|---|
| `VITE_SUPABASE_URL` | URL API Supabase |
| `VITE_SUPABASE_ANON_KEY` | Kunci publik Supabase untuk browser |
| `VITE_PUBLIC_URL` | Origin situs untuk membuat URL QR meja, tanpa path |

Nilai `VITE_*` masuk ke bundle browser. Jangan pernah mengisi Server Key Midtrans atau service-role key Supabase di variabel web.

Untuk fungsi Edge lokal, buat `supabase/functions/.env` dan isi hanya secret Sandbox yang diperlukan:

```dotenv
MIDTRANS_SERVER_KEY=
MIDTRANS_SIGNATURE_SECRET_KEY=
```

Jangan isi nilai rahasia di README atau commit file tersebut. File fungsi lokal diabaikan Git. Jalankan fungsi dari direktori repo:

```powershell
supabase functions serve --env-file supabase/functions/.env
```

Jalankan web di terminal lain:

```powershell
Set-Location web
npm install
npm run dev
```

Buka URL lokal yang dicetak Vite. Akun admin pertama dan akun staf mengikuti [panduan setup autentikasi](docs/ADMIN-AUTH-SETUP.md). Pendaftaran publik tetap dimatikan.

## Migrasi, seed, dan tes database

Urutan migrasi berada di `supabase/migrations`. Seed lokal diatur oleh `supabase/config.toml` dan memuat pengaturan kafe, meja, menu, opsi, serta pesanan contoh. Data seed hanya untuk pengujian.

Tes SQL pada `supabase/tests` berjalan di database lokal dan memakai transaksi rollback. Setelah migrasi diterapkan, jalankan per file melalui SQL Editor Supabase Studio lokal, atau lewat container database:

```powershell
$container = "supabase_db_Project_Fix_-_Copy"
Get-Content -Raw .\supabase\tests\rls.sql | docker exec -i $container psql -U postgres -d postgres -v ON_ERROR_STOP=1
Get-Content -Raw .\supabase\tests\admin_settings.sql | docker exec -i $container psql -U postgres -d postgres -v ON_ERROR_STOP=1
```

Jangan menjalankan fixture ini pada database produksi.

## Pemeriksaan web dan fungsi

Dari direktori repo:

```powershell
Set-Location web
npm test
npm run typecheck
npm run lint
npm run build
```

Tes Node untuk Edge Functions:

```powershell
$tests = Get-ChildItem ..\supabase\functions -Recurse -Filter *.test.mjs | ForEach-Object { $_.FullName }
node --test $tests
```

## Deploy Supabase

Hubungkan CLI ke project hosted, lalu terapkan migrasi:

```powershell
supabase login
supabase link --project-ref <project-ref>
supabase db push
```

Atur `MIDTRANS_SERVER_KEY` dan `MIDTRANS_SIGNATURE_SECRET_KEY` melalui Supabase Dashboard pada bagian Edge Function Secrets. Supabase menyediakan konfigurasi `SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` untuk fungsi; service-role key tidak boleh masuk ke frontend.

Deploy fungsi yang dipakai aplikasi:

```powershell
supabase functions deploy create-order
supabase functions deploy create-qris-payment
supabase functions deploy check-payment-status
supabase functions deploy get-order
supabase functions deploy get-order-for-staff
supabase functions deploy manage-staff
supabase functions deploy midtrans-webhook
supabase functions deploy create-waiter-call
supabase functions deploy feedback-prompt
supabase functions deploy submit-feedback
supabase functions deploy switch-to-cashier
```

Matikan pendaftaran pengguna baru di project hosted dan buat admin pertama sesuai [panduan autentikasi](docs/ADMIN-AUTH-SETUP.md).

## Deploy web

### Vercel

- Atur Root Directory ke `web`.
- Build Command: `npm run build`.
- Output Directory: `dist`.
- Atur `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, dan `VITE_PUBLIC_URL` pada Environment Variables.
- `web/vercel.json` mengarahkan URL aplikasi ke `index.html` agar halaman dapat dibuka langsung dan di-refresh.

### Netlify

- Atur Base Directory ke `web`.
- Build Command: `npm run build`.
- Publish Directory: `dist`.
- Atur variabel `VITE_*` yang sama pada Site Configuration.
- `web/public/_redirects` menyediakan rewrite ke `index.html`.

Pastikan `VITE_PUBLIC_URL` berisi origin deploy yang benar tanpa path, agar QR meja membuka alamat yang sesuai.

## Midtrans Sandbox

Pembayaran QRIS untuk simulasi harus memakai kredensial Sandbox, bukan kredensial produksi. Server Key dan Signature Secret Key hanya disimpan sebagai secret Edge Function. Daftarkan URL webhook yang benar untuk lingkungan lokal atau hosted, lalu gunakan QRIS Simulator Sandbox. Jangan membayar QR Sandbox memakai aplikasi pembayaran produksi.

Langkah konfigurasi, tunnel webhook, simulator, pemeriksaan status cadangan, dan diagnostik tersedia di [panduan Midtrans Sandbox](docs/MIDTRANS-SANDBOX.md).

## Keputusan dan progres

- Keputusan teknis dan visual dicatat di [docs/DECISIONS.md](docs/DECISIONS.md).
- Kriteria penerimaan, bukti tes, dan pekerjaan yang masih memerlukan pemeriksaan manual dicatat di [docs/PROGRES.md](docs/PROGRES.md).
- Spesifikasi produk lengkap ada di [docs/PLAN_KONTEKS_MAKANKUY.md](docs/PLAN_KONTEKS_MAKANKUY.md).
