# Pengujian Midtrans Sandbox

Fitur QRIS MakanKuy memakai Core API Midtrans di Sandbox. Jangan gunakan kunci produksi untuk pengujian.

## 1. Siapkan secret Edge Function

Ambil **Server Key Sandbox** dari Midtrans MAP: **Settings → Access Keys**. Jangan masukkan nilainya ke `/web`, `.env.example`, log, perintah Git, atau chat.

Untuk pengujian lokal, buat `supabase/functions/.env`:

```dotenv
MIDTRANS_SERVER_KEY=<Server Key Sandbox>
```

File itu diabaikan Git. `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` disediakan oleh Supabase lokal. Jika memakai CLI yang tidak menyediakannya, isi nilai lokal dari `supabase status -o env` ke file lokal yang sama, lalu pastikan file tetap diabaikan Git.

Jalankan Supabase lokal dan migrasi yang belum diterapkan:

```powershell
supabase start
supabase migration up
supabase functions serve --env-file supabase/functions/.env
```

Untuk proyek Supabase yang di-host, simpan Server Key di **Dashboard → Edge Functions → Secrets**, atau lewat CLI:

```powershell
supabase secrets set MIDTRANS_SERVER_KEY="<Server Key Sandbox>" --project-ref "<project-ref>"
```

Jangan mengunggah isi `supabase/functions/.env`. Fungsi memakai Server Key hanya di server. Endpoint `midtrans-webhook` disetel `verify_jwt = false` supaya Midtrans dapat mengirim notifikasi tanpa token Supabase; verifikasi `signature_key` tetap wajib.

## 2. Buka webhook lokal melalui tunnel

Midtrans memerlukan URL yang dapat dijangkau dari internet; `localhost` tidak dapat menerima notifikasi. Saat Supabase lokal berjalan, buka terminal lain:

```powershell
ngrok http 54321
```

Salin alamat HTTPS yang diberikan tunnel dan tambahkan path:

```text
https://<alamat-tunnel>/functions/v1/midtrans-webhook
```

Di Midtrans Sandbox MAP, buka **Settings → Configuration**, isi alamat itu pada **Payment Notification URL**, lalu simpan. Gunakan alamat HTTPS aktif. URL tunnel dapat berubah saat tunnel dimulai ulang, sehingga pengaturan MAP perlu diperbarui.

Untuk lingkungan yang di-host, gunakan URL fungsi Supabase:

```text
https://<project-ref>.supabase.co/functions/v1/midtrans-webhook
```

## 3. Buat transaksi QRIS

Buat order QRIS melalui alur checkout, lalu simpan token order dari respons server. Sebelum halaman pembayaran Prompt 3.3 tersedia, panggil fungsi langsung:

```powershell
$anonKey = "<SUPABASE_ANON_KEY>"
$body = '{"token":"<ORDER_TOKEN>"}'
curl.exe -X POST "http://127.0.0.1:54321/functions/v1/create-qris-payment" `
  -H "apikey: $anonKey" `
  -H "Authorization: Bearer $anonKey" `
  -H "Content-Type: application/json" `
  -d $body
```

Respons berisi `qr_code_url` dan `expires_at`. Nilai total dan `order_id` berasal dari database server, bukan dari isi permintaan browser. Permintaan ulang selama percobaan masih aktif mengembalikan QR yang sama.

## 4. Simulasikan pembayaran QRIS

1. Salin `qr_code_url` dari respons.
2. Buka [QRIS Simulator Sandbox](https://simulator.sandbox.midtrans.com/v2/qris/index) dan masukkan URL gambar QR tersebut.
3. Jalankan simulasi pembayaran berhasil. Jangan pindai QR Sandbox memakai aplikasi bank/e-wallet produksi atau melakukan pembayaran sungguhan. Midtrans memperingatkan bahwa referensi Sandbox QRIS dapat terkait ke lingkungan produksi dan dana nyata berisiko tidak dapat dipulihkan.
4. Tunggu webhook. Jika notifikasi terlambat, panggil fungsi status maksimal sekali per 10 detik per token:

```powershell
$body = '{"token":"<ORDER_TOKEN>"}'
curl.exe -X POST "http://127.0.0.1:54321/functions/v1/check-payment-status" `
  -H "apikey: $anonKey" `
  -H "Authorization: Bearer $anonKey" `
  -H "Content-Type: application/json" `
  -d $body
```

Jika dibatasi, respons `429` menyertakan `Retry-After`. Pembayaran Sandbox yang sukses harus membuat `orders.payment_status = 'lunas'` dan `orders.kitchen_status = 'baru'`. Order yang belum dibayar tidak masuk antrean dapur.

## Catatan integrasi

- Charge memakai Core API `POST /v2/charge` dengan `payment_type: "gopay"` untuk menghasilkan QR. Midtrans mendokumentasikan bahwa QR ini dapat dibayar oleh aplikasi QRIS; notifikasi untuk pembayaran yang dipindai sebagai QRIS menggunakan `payment_type: "qris"`.
- Webhook memeriksa `SHA512(order_id + status_code + gross_amount + ServerKey)`, lalu mencocokkan order ID serta nominal dengan percobaan di database sebelum mengubah status.
- Notifikasi yang sama diproses satu kali. Status `Lunas` tidak diturunkan oleh notifikasi yang datang belakangan.

## Dokumentasi resmi yang digunakan

- [Core API E-Wallet Integration](https://docs.midtrans.com/docs/coreapi-e-money-integration)
- [HTTP(S) Notification / Webhooks](https://docs.midtrans.com/docs/https-notification-webhooks)
- [GET Status API Requests](https://docs.midtrans.com/docs/get-status-api-requests)
- [Core API Advanced Features: Custom Transaction Expiry](https://docs.midtrans.com/docs/coreapi-advanced-features)
- [Testing Payment on Sandbox](https://docs.midtrans.com/docs/testing-payment-on-sandbox)

## Verifikasi signature notifikasi

Sejak 28 Oktober 2026 Midtrans menandatangani notifikasi dengan Signature Secret Key
yang terpisah dari Server Key (Settings > Access Keys). Webhook memverifikasi dengan
MIDTRANS_SIGNATURE_SECRET_KEY. Server Key hanya dipakai bila variabel itu tidak diatur.
Saat deploy, atur ketiganya sebagai secret fungsi Supabase, bukan hanya di .env lokal.

## Menguji webhook

- Tombol "Test notification URL" memakai order ID buatan dan harus menampilkan "Tested".
- Uji sebenarnya: buat pesanan QRIS, tutup halaman status, klik Paid di simulator, lalu
  pastikan ngrok inspector mencatat POST /functions/v1/midtrans-webhook dengan respons 200
  dan pesanan menjadi Lunas tanpa halaman status dibuka.

## Diagnostik

node supabase/scripts/diagnose-midtrans-notification.mjs <notif.json>
Hanya mencetak tipe field dan hasil cocok atau tidak per key. Tidak pernah mencetak
key atau signature. Simpan notif.json di luar repo dan hapus setelah dipakai.

## Kode galat webhook

401 INVALID_SIGNATURE: key tidak cocok atau payload cacat (lihat log server untuk alasannya)
400: payload tidak valid, order ID lebih dari 64 karakter, atau pembayaran tidak diterima
404 UNKNOWN_ORDER: order ID tidak ada di database
