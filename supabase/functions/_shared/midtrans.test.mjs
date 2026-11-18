import assert from "node:assert/strict";
import test from "node:test";
import {
  getQrCodeUrl,
  parseRupiahAmount,
  sha512Hex,
  verifyMidtransSignature,
} from "./midtrans.ts";

const serverKey = "sandbox-server-key-for-tests";
const validNotification = {
  order_id: "MK-181126-001-1",
  status_code: "200",
  gross_amount: "26450.00",
};

test("validates Midtrans SHA-512 signature", async () => {
  const signature = await sha512Hex(
    `${validNotification.order_id}${validNotification.status_code}${validNotification.gross_amount}${serverKey}`,
  );

  assert.equal(
    await verifyMidtransSignature(
      { ...validNotification, signature_key: signature },
      serverKey,
    ),
    true,
  );
  assert.equal(
    await verifyMidtransSignature(
      { ...validNotification, signature_key: "0".repeat(128) },
      serverKey,
    ),
    false,
  );
});

test("parses Rupiah amounts without rounding fractional values", () => {
  assert.equal(parseRupiahAmount("26450.00"), 26450);
  assert.equal(parseRupiahAmount(26450), 26450);
  assert.equal(parseRupiahAmount("26450.50"), null);
  assert.equal(parseRupiahAmount("26,450"), null);
});

test("accepts only HTTPS QR-code URLs from Midtrans Sandbox", () => {
  assert.equal(
    getQrCodeUrl({
      actions: [
        {
          name: "generate-qr-code",
          method: "GET",
          url: "https://api.sandbox.midtrans.com/v2/gopay/transaction/qr-code",
        },
      ],
    }),
    "https://api.sandbox.midtrans.com/v2/gopay/transaction/qr-code",
  );
  assert.equal(
    getQrCodeUrl({
      actions: [
        {
          name: "generate-qr-code",
          method: "GET",
          url: "https://attacker.example/v2/gopay/transaction/qr-code",
        },
      ],
    }),
    null,
  );
});
