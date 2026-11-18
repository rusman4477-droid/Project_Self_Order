import assert from "node:assert/strict";
import test from "node:test";

let handler;
globalThis.Deno = {
  serve(value) {
    handler = value;
  },
  env: {
    get(name) {
      return name === "SUPABASE_URL"
        ? "http://supabase.test"
        : "test-service-role-key";
    },
  },
};

await import("./index.ts");

const requestBody = {
  table_code: "23456789",
  customer_name: "Rani",
  items: [
    {
      product_id: "00000000-0000-4000-8000-000000000002",
      quantity: 2,
      option_ids: [],
      note: null,
    },
  ],
  payment_method: "qris",
  idempotency_key: "00000000-0000-4000-8000-000000000004",
};

test("preflight succeeds without calling the database", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected fetch");
  };

  const response = await handler(
    new Request("http://edge.test", { method: "OPTIONS" }),
  );

  assert.equal(response.status, 204);
  assert.equal(fetchCalled, false);
});

test("rejects browser-supplied total before calling the database", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected fetch");
  };

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ ...requestBody, total_rupiah: 1 }),
    }),
  );
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error.code, "INVALID_REQUEST");
  assert.equal(fetchCalled, false);
});

test("returns only the public order result from the database", async () => {
  let rpcRequest;
  globalThis.fetch = async (url, options) => {
    rpcRequest = { url, options };
    return new Response(
      JSON.stringify({
        ok: true,
        response: {
          order_number: "MK-181126-001",
          token: "00000000-0000-4000-8000-000000000004",
          total_rupiah: 23000,
          expires_at: "2026-11-18T01:00:00.000000Z",
          payment_method: "qris",
        },
        replayed: false,
      }),
      { status: 200 },
    );
  };

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
    }),
  );
  const body = await response.json();
  const rpcBody = JSON.parse(rpcRequest.options.body);

  assert.equal(response.status, 201);
  assert.equal(rpcRequest.url, "http://supabase.test/rest/v1/rpc/create_order");
  assert.equal(rpcBody.p_items[0].quantity, 2);
  assert.equal("total_rupiah" in rpcBody, false);
  assert.equal("id" in body, false);
  assert.equal(body.order_number, "MK-181126-001");
});

test("maps idempotent retries and active-order conflicts", async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        ok: true,
        response: {
          order_number: "MK-181126-001",
          token: "00000000-0000-4000-8000-000000000004",
          total_rupiah: 23000,
          expires_at: "2026-11-18T01:00:00.000000Z",
          payment_method: "qris",
        },
        replayed: true,
      }),
      { status: 200 },
    );

  const replay = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify(requestBody),
    }),
  );
  assert.equal(replay.status, 200);

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        ok: false,
        code: "ACTIVE_ORDER_LIMIT",
      }),
      { status: 200 },
    );
  const conflict = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify(requestBody),
    }),
  );
  const body = await conflict.json();

  assert.equal(conflict.status, 409);
  assert.equal(body.error.code, "ACTIVE_ORDER_LIMIT");
});
