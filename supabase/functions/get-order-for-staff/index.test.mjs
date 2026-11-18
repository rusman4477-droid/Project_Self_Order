import assert from "node:assert/strict";
import test from "node:test";

let handler;
const environment = {
  SUPABASE_URL: "http://supabase.test",
  SUPABASE_ANON_KEY: "test-anon-key",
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

const orderId = "00000000-0000-4000-8000-000000000001";
const accessToken = "header.payload.signature";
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
  items: [],
};

function request(body = { order_id: orderId }, authorization = `Bearer ${accessToken}`) {
  return new Request("http://edge.test", {
    method: "POST",
    headers: { authorization },
    body: JSON.stringify(body),
  });
}

test("requires a bearer token before calling the staff RPC", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected fetch");
  };

  const response = await handler(request({ order_id: orderId }, ""));
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.error.code, "UNAUTHORIZED");
  assert.equal(fetchCalled, false);
});

test("forwards the staff JWT to the role-checked RPC and returns no token", async () => {
  let requestDetails;
  globalThis.fetch = async (url, options) => {
    requestDetails = { url, options };
    return new Response(
      JSON.stringify({
        ok: true,
        order: {
          order_number: "MK-181126-001",
          payment_status: "lunas",
          kitchen_status: "baru",
          cancel_reason: null,
          cancel_note: null,
          receipt,
          token: "must not be returned",
        },
      }),
    );
  };

  const response = await handler(request());
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(
    requestDetails.url,
    "http://supabase.test/rest/v1/rpc/get_order_receipt_for_staff",
  );
  assert.equal(requestDetails.options.headers.Authorization, `Bearer ${accessToken}`);
  assert.deepEqual(JSON.parse(requestDetails.options.body), {
    p_order_id: orderId,
  });
  assert.equal(body.sandbox_mode, true);
  assert.equal(body.order.order_number, "MK-181126-001");
  assert.equal("token" in body.order, false);
});

test("does not turn a production key into a Sandbox receipt marker", async () => {
  environment.MIDTRANS_SERVER_KEY = "Mid-server-test";
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        ok: true,
        order: {
          order_number: "MK-181126-001",
          payment_status: "lunas",
          kitchen_status: "baru",
          cancel_reason: null,
          cancel_note: null,
          receipt,
        },
      }),
    );

  const response = await handler(request());
  const body = await response.json();

  assert.equal(body.sandbox_mode, false);
  environment.MIDTRANS_SERVER_KEY = "SB-Mid-server-test";
});

test("requires a v4 order ID in the request", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected fetch");
  };

  const response = await handler(request({ order_id: "MK-181126-001" }));
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error.code, "INVALID_REQUEST");
  assert.equal(fetchCalled, false);
});
