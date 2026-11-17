# Makan Kuy

Kerangka aplikasi pemesanan mandiri untuk kafe fiktif Makan Kuy di Tarakan.

## Menjalankan web secara lokal

```powershell
cd web
npm install
npm run dev
```

Pemeriksaan dan build:

```powershell
npm run typecheck
npm run lint
npm run build
npm run preview
```

Salin `.env.example` menjadi `.env.local` jika variabel Supabase publik diperlukan.
Jangan masukkan nilai secret ke aplikasi web atau repositori.
