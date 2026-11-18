import assert from "node:assert/strict";
import test from "node:test";
import { sha512Hex } from "../_shared/midtrans.ts";

let handler;
const serverKey = "test-midtrans-server";
globalThis.Deno = {
  serve(value) {
    handler = value;
  },
  env: {
    get(name) {
      return {
        SUPABASE_URL: "http://supabase.test",
        SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
        MIDTRANS_SERVER_KEY: serverKey,
      }[name];
    },
  },
};

await import("./index.ts");

async function createNotification(overrides = {}) {
  const payload = {
    order_id: "MK-181126-001-1",
    status_code: "200",
    gross_amount: "26450.00",
    transaction_status: "settlement",
    transaction_id: "20000000-0000-4000-8000-000000000001",
    payment_type: "qris",
    currency: "IDR",
    fraud_status: "accept",
    transaction_time: "2026-11-18 10:00:00",
    ...overrides,
  };
  payload.signature_key = await sha512Hex(
    `${payload.order_id}${payload.status_code}${payload.gross_amount}${serverKey}`,
  );
  return payload;
}

async function postNotification(payload) {
  return handler(
    new Request("http://edge.test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
}

test("rejects an invalid signature before any database mutation", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected database call");
  };
  const payload = await createNotification();
  payload.signature_key = "0".repeat(128);

  const response = await postNotification(payload);
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.error, "INVALID_SIGNATURE");
  assert.equal(fetchCalled, false);
});

test("passes a valid signed event to the atomic database status function", async () => {
  let rpcRequest;
  globalThis.fetch = async (url, options) => {
    rpcRequest = { url, options };
    return new Response(
      JSON.stringify({
        ok: true,
        duplicate: false,
        attempt_status: "lunas",
        payment_status: "lunas",
      }),
    );
  };

  const response = await postNotification(await createNotification());
  const body = await response.json();
  const rpcBody = JSON.parse(rpcRequest.options.body);

  assert.equal(response.status, 200);
  assert.equal(body.duplicate, false);
  assert.equal(
    rpcRequest.url,
    "http://supabase.test/rest/v1/rpc/apply_midtrans_payment_status",
  );
  assert.equal(rpcBody.p_provider_order_id, "MK-181126-001-1");
  assert.equal(rpcBody.p_amount_rupiah, 26450);
  assert.equal(rpcBody.p_provider_status, "settlement");
});

test("returns a duplicate acknowledgement without applying a notification twice", async () => {
  let rpcCount = 0;
  globalThis.fetch = async () => {
    rpcCount += 1;
    return new Response(
      JSON.stringify({
        ok: true,
        duplicate: true,
        attempt_status: "lunas",
        payment_status: "lunas",
      }),
    );
  };

  const response = await postNotification(await createNotification());
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.duplicate, true);
  assert.equal(rpcCount, 1);
});

test("rejects an unknown order or amount mismatch reported by the database", async () => {
  const codes = ["UNKNOWN_ORDER", "AMOUNT_MISMATCH"];
  for (const code of codes) {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ ok: false, code }));
    const response = await postNotification(await createNotification());
    const body = await response.json();

    assert.equal(response.status, code === "UNKNOWN_ORDER" ? 404 : 400);
    assert.equal(body.error, code);
  }
});

test("allows pending events after a paid event to reach the monotonic database reducer", async () => {
  const statuses = [];
  globalThis.fetch = async (_url, options) => {
    statuses.push(JSON.parse(options.body).p_provider_status);
    return new Response(
      JSON.stringify({
        ok: true,
        duplicate: false,
        attempt_status: "lunas",
        payment_status: "lunas",
      }),
    );
  };

  await postNotification(await createNotification());
  const latePending = await createNotification({
    transaction_status: "pending",
    transaction_time: "2026-11-18 09:59:00",
  });
  await postNotification(latePending);

  assert.deepEqual(statuses, ["settlement", "pending"]);
});
