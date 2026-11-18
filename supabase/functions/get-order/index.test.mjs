import assert from "node:assert/strict";
import test from "node:test";

let handler;
const token = "00000000-0000-4000-8000-000000000001";
const environment = {
  SUPABASE_URL: "http://supabase.test",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
  MIDTRANS_SERVER_KEY: "SB-Mid-server-test",
};
globalThis.Deno = {
  serve(value) {
    handler = value;
  },
  env: {
    get(name) {
      return environment[name];
    },
  },
};

await import("./index.ts");

function order(overrides = {}) {
  return {
    order_number: "MK-181126-001",
    payment_status: "menunggu_pembayaran",
    kitchen_status: null,
    payment_method: "qris",
    fulfillment_mode: "antar",
    expires_at: "2026-11-18T04:15:00Z",
    cancel_reason: null,
    cancel_note: null,
    total_rupiah: 23000,
    subtotal_rupiah: 23000,
    tax_rupiah: 0,
    service_fee_rupiah: 0,
    created_at: "2026-11-18T04:00:00Z",
    paid_at: null,
    customer_name: "Rani",
    table_id: "10000000-0000-4000-8000-000000000001",
    table_label: "Meja 1",
    cash_enabled: true,
    latest_attempt_status: "menunggu_pembayaran",
    qr_code_url:
      "https://api.sandbox.midtrans.com/v2/gopay/tx/qr-code",
    items: [
      {
        product_id: "20000000-0000-4000-8000-000000000001",
        name: "Kopi Tarakan",
        unit_price_rupiah: 23000,
        options_total_rupiah: 0,
        unit_total_rupiah: 23000,
        quantity: 1,
        options: [],
        note: null,
        subtotal_rupiah: 23000,
      },
    ],
    receipt: null,
    internal_note: "must not be returned",
    ...overrides,
  };
}

test("validates the token before calling the database", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected fetch");
  };

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token, extra: true }),
    }),
  );
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error.code, "INVALID_REQUEST");
  assert.equal(fetchCalled, false);
});

test("returns only safe status fields and the server-provided QR image URL", async () => {
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ ok: true, order: order() }));
  };

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );
  const body = await response.json();
  const rpcBody = JSON.parse(request.options.body);

  assert.equal(response.status, 200);
  assert.equal(request.url, "http://supabase.test/rest/v1/rpc/get_order_by_token");
  assert.deepEqual(rpcBody, { p_token: token });
  assert.equal(body.order.order_number, "MK-181126-001");
  assert.equal(body.order.qr_code_url.includes("midtrans.com"), true);
  assert.equal(body.sandbox_mode, true);
  assert.equal("internal_note" in body.order, false);
  assert.equal("token" in body.order, false);
});

test("includes receipt snapshots only after payment and strips extra fields", async () => {
  const receipt = {
    cafe_name: "Makan Kuy",
    logo_url: null,
    address: null,
    contact: null,
    customer_name: "Rani",
    table_label: "Meja 1",
    created_at: "2026-11-18T04:00:00Z",
    paid_at: "2026-11-18T04:03:00Z",
    subtotal_rupiah: 23000,
    tax_rupiah: 0,
    service_fee_rupiah: 0,
    total_rupiah: 23000,
    payment_method: "qris",
    payment_reference: "transaction",
    items: order().items,
    private_comment: "not for customer",
  };
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        ok: true,
        order: order({
          payment_status: "lunas",
          kitchen_status: "baru",
          paid_at: receipt.paid_at,
          qr_code_url: null,
          latest_attempt_status: "lunas",
          receipt,
        }),
      }),
    );

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.order.receipt.payment_reference, "transaction");
  assert.equal("private_comment" in body.order.receipt, false);
  assert.equal(body.order.kitchen_status, "baru");
  assert.equal(body.order.receipt.cafe_name, "Makan Kuy");
});

test("derives production mode on the server and rejects an unknown key format", async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ ok: true, order: order() }));
  environment.MIDTRANS_SERVER_KEY = "Mid-server-test";

  const productionResponse = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );
  const productionBody = await productionResponse.json();
  assert.equal(productionBody.sandbox_mode, false);

  environment.MIDTRANS_SERVER_KEY = "invalid";
  const invalidConfigResponse = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );
  assert.equal(invalidConfigResponse.status, 500);
  environment.MIDTRANS_SERVER_KEY = "SB-Mid-server-test";
});

test("maps an unknown token to the invalid-order response", async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ ok: false, code: "ORDER_NOT_FOUND" }));

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );
  const body = await response.json();

  assert.equal(response.status, 404);
  assert.equal(body.error.code, "ORDER_NOT_FOUND");
});
