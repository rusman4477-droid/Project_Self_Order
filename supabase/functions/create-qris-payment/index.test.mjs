import assert from "node:assert/strict";
import test from "node:test";

let handler;
const serviceRoleKey = "test-service-role";
const serverKey = "test-midtrans-server";
const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
globalThis.Deno = {
  serve(value) {
    handler = value;
  },
  env: {
    get(name) {
      return {
        SUPABASE_URL: "http://supabase.test",
        SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
        MIDTRANS_SERVER_KEY: serverKey,
      }[name];
    },
  },
};

await import("./index.ts");

const token = "00000000-0000-4000-8000-000000000001";

test("creates a QRIS attempt using only database amount and reuses the saved QR", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    if (url.endsWith("/begin_qris_payment")) {
      return new Response(
        JSON.stringify({
          ok: true,
          reused: false,
          attempt_id: "10000000-0000-4000-8000-000000000001",
          provider_order_id: "MK-181126-001-1",
          amount_rupiah: 26450,
          expires_at: expiresAt,
        }),
      );
    }
    if (url === "https://api.sandbox.midtrans.com/v2/charge") {
      const requestBody = JSON.parse(options.body);
      assert.equal(requestBody.payment_type, "gopay");
      assert.deepEqual(requestBody.transaction_details, {
        order_id: "MK-181126-001-1",
        gross_amount: 26450,
      });
      assert.equal(requestBody.custom_expiry.unit, "second");
      assert.equal(
        options.headers.Authorization,
        `Basic ${btoa(`${serverKey}:`)}`,
      );
      return new Response(
        JSON.stringify({
          order_id: "MK-181126-001-1",
          transaction_id: "20000000-0000-4000-8000-000000000001",
          transaction_status: "pending",
          gross_amount: "26450.00",
          currency: "IDR",
          actions: [
            {
              name: "generate-qr-code",
              method: "GET",
              url: "https://api.sandbox.midtrans.com/v2/gopay/tx/qr-code",
            },
          ],
        }),
        { status: 201 },
      );
    }
    if (url.endsWith("/complete_qris_payment_attempt")) {
      return new Response(
        JSON.stringify({
          ok: true,
          attempt_status: "menunggu_pembayaran",
          qr_code_url: "https://api.sandbox.midtrans.com/v2/gopay/tx/qr-code",
        }),
      );
    }
    throw new Error(`unexpected request ${url}`);
  };

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    }),
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(
    body.qr_code_url,
    "https://api.sandbox.midtrans.com/v2/gopay/tx/qr-code",
  );
  assert.equal(body.expires_at, expiresAt);
  assert.equal(requests.length, 3);
  assert.equal(JSON.parse(requests[0].options.body).p_token, token);
});

test("returns a saved active QR without creating another Midtrans transaction", async () => {
  let fetchCount = 0;
  globalThis.fetch = async (url) => {
    fetchCount += 1;
    assert.ok(url.endsWith("/begin_qris_payment"));
    return new Response(
      JSON.stringify({
        ok: true,
        reused: true,
        qr_code_url: "https://api.sandbox.midtrans.com/v2/gopay/tx/qr-code",
        expires_at: expiresAt,
      }),
    );
  };

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(fetchCount, 1);
  assert.equal(body.qr_code_url.includes("sandbox.midtrans.com"), true);
});

test("rejects malformed or extra browser input before database access", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected fetch");
  };

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token, amount_rupiah: 1 }),
    }),
  );
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error.code, "INVALID_REQUEST");
  assert.equal(fetchCalled, false);
});
