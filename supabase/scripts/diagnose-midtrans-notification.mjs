#!/usr/bin/env node
// Memeriksa SECARA LOKAL key mana yang menandatangani sebuah notifikasi Midtrans.
// Tidak ada key, signature, order ID, atau nominal yang dicetak. Hanya hasil cocok/tidak.
//
// Pemakaian:
//   1. Salin body JSON notifikasi dari ngrok inspector (http://127.0.0.1:4040) ke file
//      di LUAR repo, mis. /tmp/notif.json (hapus setelah selesai).
//   2. (Opsional) tambahkan MIDTRANS_SIGNATURE_SECRET_KEY=... dari Settings > Access Keys
//      ke supabase/functions/.env (file ini sudah di-gitignore).
//   3. node supabase/scripts/diagnose-midtrans-notification.mjs /tmp/notif.json
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const [, , notifPath, envPath = "supabase/functions/.env"] = process.argv;
if (!notifPath) { console.error("Pemakaian: node diagnose-midtrans-notification.mjs <notif.json> [.env]"); process.exit(2); }

const env = Object.fromEntries(
  readFileSync(envPath, "utf8").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }),
);
const n = JSON.parse(readFileSync(notifPath, "utf8"));
const fp = (v) => createHash("sha256").update(v).digest("hex").slice(0, 6);

console.log("— Bentuk payload (tanpa nilai) —");
for (const f of ["order_id", "status_code", "gross_amount", "signature_key"]) {
  console.log(`${f}: ${typeof n[f]}${typeof n[f] === "string" ? `, panjang ${n[f].length}` : ""}`);
}
console.log("order_id dari tombol Test notification:", String(n.order_id ?? "").startsWith("payment_notif_test"));
console.log("status_code:", n.status_code, "| transaction_status:", n.transaction_status, "| payment_type:", n.payment_type);

const candidates = [
  ["MIDTRANS_SERVER_KEY", env.MIDTRANS_SERVER_KEY],
  ["MIDTRANS_SIGNATURE_SECRET_KEY", env.MIDTRANS_SIGNATURE_SECRET_KEY],
].filter(([, v]) => v);

console.log("\n— Key di .env (sidik jari SHA-256 6 hex, aman dibagikan) —");
for (const [name, v] of candidates) console.log(`${name}: sidik jari ${fp(v)}, panjang ${v.length}`);
if (env.MIDTRANS_SERVER_KEY && env.MIDTRANS_SIGNATURE_SECRET_KEY) {
  console.log("Server Key == Signature Secret Key ?", env.MIDTRANS_SERVER_KEY === env.MIDTRANS_SIGNATURE_SECRET_KEY);
}

console.log("\n— Hasil pencocokan signature —");
let any = false;
for (const [name, v] of candidates) {
  const sig = createHash("sha512").update(`${n.order_id}${n.status_code}${n.gross_amount}${v}`).digest("hex");
  const ok = typeof n.signature_key === "string" && sig === n.signature_key.toLowerCase();
  any ||= ok;
  console.log(`${name}: ${ok ? "COCOK" : "tidak cocok"}`);
}
if (!any) console.log("\nTidak ada key yang cocok. Jika payload ini dari tombol Test notification, mungkin payload uji tidak ditandatangani dengan key merchant; ulangi dengan notifikasi dari transaksi Sandbox sungguhan.");
