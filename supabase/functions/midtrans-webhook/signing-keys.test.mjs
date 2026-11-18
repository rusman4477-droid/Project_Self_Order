import assert from "node:assert/strict";
import test from "node:test";
import { sha512Hex } from "../_shared/midtrans.ts";

let handler;
const SSK = "ssk-test-value-aaaaaaaa";
const SERVER = "server-test-value-bbbbbbbb";
globalThis.Deno = {
  serve(v) { handler = v; },
  env: { get: (n) => ({
    SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "srk",
    MIDTRANS_SERVER_KEY: SERVER, MIDTRANS_SIGNATURE_SECRET_KEY: SSK,
  })[n] },
};
await import("./index.ts");

async function post(key, extra = {}) {
  const p = { order_id: "MK-181126-001-1", status_code: "200", gross_amount: "26450.00",
    transaction_status: "settlement", transaction_id: "t", payment_type: "gopay", currency: "IDR",
    fraud_status: "accept", ...extra };
  p.signature_key = await sha512Hex(`${p.order_id}${p.status_code}${p.gross_amount}${key}`);
  return handler(new Request("http://x", { method: "POST", body: JSON.stringify(p) }));
}

test("notifikasi bertanda tangan Signature Secret Key diteruskan ke database", async () => {
  let rpc = 0;
  globalThis.fetch = async () => { rpc += 1; return new Response(JSON.stringify({ ok: true })); };
  const res = await post(SSK);
  assert.equal(res.status, 200);
  assert.equal(rpc, 1);
});

test("notifikasi bertanda tangan Server Key ditolak 401 dan tidak menyentuh database", async () => {
  let rpc = 0;
  const logs = [];
  const warn = console.warn; console.warn = (...a) => logs.push(a);
  globalThis.fetch = async () => { rpc += 1; return new Response("{}"); };
  const res = await post(SERVER);
  console.warn = warn;
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: "INVALID_SIGNATURE" });
  assert.equal(rpc, 0);
  const logged = JSON.stringify(logs);
  assert.match(logged, /NO_KEY_MATCH/);
  assert.equal(logged.includes(SSK) || logged.includes(SERVER), false);
});

const TEST_ORDER = "payment_notif_test_M000000000_cbf3a485-e5a3-4a09-93ac-d942b7b3522f";

test("notifikasi uji dari dashboard dengan signature sah dibalas 200 tanpa menyentuh database", async () => {
  let rpc = 0;
  globalThis.fetch = async () => { rpc += 1; return new Response("{}"); };
  const res = await post(SSK, { order_id: TEST_ORDER, gross_amount: "105000.00" });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, test: true });
  assert.equal(rpc, 0);
});

test("notifikasi uji dengan signature salah tetap ditolak 401", async () => {
  globalThis.fetch = async () => { throw new Error("database tidak boleh dipanggil"); };
  const warn = console.warn; console.warn = () => {};
  const res = await post(SERVER, { order_id: TEST_ORDER });
  console.warn = warn;
  assert.equal(res.status, 401);
});

test("order ID asli tidak terpengaruh jalur uji", async () => {
  let rpc = 0;
  globalThis.fetch = async () => { rpc += 1; return new Response(JSON.stringify({ ok: true })); };
  const res = await post(SSK, { order_id: "MK-181126-001-1" });
  assert.equal(res.status, 200);
  assert.equal(rpc, 1);
});
