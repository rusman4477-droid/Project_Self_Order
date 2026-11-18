import assert from "node:assert/strict";
import test from "node:test";
import {
  checkMidtransSignature,
  describeSignatureFailure,
  getSigningKeys,
  sha512Hex,
  validateMidtransStatusResponse,
} from "./midtrans.ts";

const SSK = "ssk-test-value-aaaaaaaa";
const OLD_SSK = "ssk-test-value-previous";
const SERVER = "server-test-value-bbbbbbbb";
const env = (map) => (name) => map[name];

async function signed(key, overrides = {}) {
  const n = { order_id: "MK-181126-001-1", status_code: "200", gross_amount: "26450.00", ...overrides };
  return { ...n, signature_key: await sha512Hex(`${n.order_id}${n.status_code}${n.gross_amount}${key}`) };
}

test("memakai Signature Secret Key bila diatur, Server Key tidak lagi diterima", async () => {
  const keys = getSigningKeys(env({ MIDTRANS_SIGNATURE_SECRET_KEY: SSK, MIDTRANS_SERVER_KEY: SERVER }));
  assert.deepEqual(keys.map((k) => k.source), ["signature_secret"]);
  assert.equal((await checkMidtransSignature(await signed(SSK), keys)).valid, true);
  const bySever = await checkMidtransSignature(await signed(SERVER), keys);
  assert.equal(bySever.valid, false);
  assert.equal(bySever.reason, "NO_KEY_MATCH");
});

test("jatuh ke Server Key hanya jika Signature Secret Key belum diatur", async () => {
  const keys = getSigningKeys(env({ MIDTRANS_SERVER_KEY: SERVER }));
  assert.deepEqual(keys.map((k) => k.source), ["server_key"]);
  assert.equal((await checkMidtransSignature(await signed(SERVER), keys)).valid, true);
});

test("menerima Signature Secret Key sebelumnya selama masa rotasi", async () => {
  const keys = getSigningKeys(env({
    MIDTRANS_SIGNATURE_SECRET_KEY: SSK,
    MIDTRANS_SIGNATURE_SECRET_KEY_PREVIOUS: OLD_SSK,
  }));
  const result = await checkMidtransSignature(await signed(OLD_SSK), keys);
  assert.deepEqual(result, { valid: true, source: "signature_secret_previous" });
});

test("tetap menolak order_id, status_code, atau nominal yang diubah", async () => {
  const keys = getSigningKeys(env({ MIDTRANS_SIGNATURE_SECRET_KEY: SSK }));
  for (const tamper of [{ order_id: "MK-181126-001-2" }, { status_code: "201" }, { gross_amount: "1.00" }]) {
    const n = { ...(await signed(SSK)), ...tamper };
    assert.equal((await checkMidtransSignature(n, keys)).valid, false);
  }
});

test("membedakan payload cacat dari signature yang tidak cocok", async () => {
  const keys = getSigningKeys(env({ MIDTRANS_SIGNATURE_SECRET_KEY: SSK }));
  const numeric = await checkMidtransSignature({ ...(await signed(SSK)), gross_amount: 26450 }, keys);
  assert.equal(numeric.reason, "MALFORMED_PAYLOAD");
  assert.deepEqual(numeric.malformedFields, ["gross_amount"]);
  const badFormat = await checkMidtransSignature({ ...(await signed(SSK)), signature_key: "abc" }, keys);
  assert.equal(badFormat.reason, "BAD_SIGNATURE_FORMAT");
});

test("log diagnostik tidak memuat key, signature, maupun nominal", async () => {
  const keys = getSigningKeys(env({ MIDTRANS_SIGNATURE_SECRET_KEY: SSK }));
  const n = await signed(SERVER);
  const check = await checkMidtransSignature(n, keys);
  const text = JSON.stringify(describeSignatureFailure(n, check, keys));
  for (const secret of [SSK, SERVER, n.signature_key, n.gross_amount, n.order_id]) {
    assert.equal(text.includes(secret), false);
  }
  assert.match(text, /NO_KEY_MATCH/);
});

const expected = { orderId: "MK-181126-001-1", amountRupiah: 26450 };
const resp = (o = {}) => ({
  order_id: "MK-181126-001-1", transaction_id: "t", transaction_status: "pending",
  status_code: "201", gross_amount: "26450.00", currency: "IDR", payment_type: "gopay", ...o,
});

test("respons Get Status pending (201) dan settlement (200) diterima", () => {
  assert.equal(validateMidtransStatusResponse(resp(), expected).ok, true);
  assert.equal(validateMidtransStatusResponse(resp({ transaction_status: "settlement", status_code: "200" }), expected).ok, true);
});

test("validasi order ID, nominal, mata uang, dan metode tetap ketat", () => {
  const cases = [
    [{ order_id: "MK-181126-001-9" }, "order_id"],
    [{ gross_amount: "26451.00" }, "gross_amount"],
    [{ gross_amount: "26450.50" }, "gross_amount_format"],
    [{ currency: "USD" }, "currency"],
    [{ payment_type: "bank_transfer" }, "payment_type"],
  ];
  for (const [override, field] of cases) {
    const r = validateMidtransStatusResponse(resp(override), expected);
    assert.equal(r.ok, false);
    assert.deepEqual(r.failedFields, [field]);
  }
});

test("badan galat 'transaksi tidak ditemukan' dan status_code yang janggal ditolak", () => {
  assert.deepEqual(validateMidtransStatusResponse(resp({ transaction_status: "expire", status_code: "404" }), expected).failedFields, ["status_code"]);
  assert.deepEqual(validateMidtransStatusResponse(resp({ transaction_status: "settlement", status_code: "201" }), expected).failedFields, ["status_code"]);
  assert.equal(validateMidtransStatusResponse(resp({ transaction_status: "expire", status_code: "407" }), expected).ok, true);
});
