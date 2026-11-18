import assert from "node:assert/strict";
import test from "node:test";

let handler;
const token = "00000000-0000-4000-8000-000000000001";
globalThis.Deno = {
  serve(value) {
    handler = value;
  },
  env: {
    get(name) {
      return {
        SUPABASE_URL: "http://supabase.test",
        SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
      }[name];
    },
  },
};

await import("./index.ts");

test("refuses to switch while a QRIS attempt is pending", async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ ok: false, code: "ATTEMPT_IN_PROGRESS" }),
    );

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );
  const body = await response.json();

  assert.equal(response.status, 409);
  assert.equal(body.error.code, "ATTEMPT_IN_PROGRESS");
});

test("confirms the server-side switch after a QRIS attempt is terminal", async () => {
  let rpcRequest;
  globalThis.fetch = async (url, options) => {
    rpcRequest = { url, options };
    return new Response(
      JSON.stringify({ ok: true, payment_method: "kasir" }),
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
  assert.equal(body.payment_method, "kasir");
  assert.equal(
    rpcRequest.url,
    "http://supabase.test/rest/v1/rpc/switch_order_to_cashier",
  );
  assert.deepEqual(JSON.parse(rpcRequest.options.body), { p_token: token });
});

test("rejects malformed input without contacting the database", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected fetch");
  };

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token, payment_method: "kasir" }),
    }),
  );

  assert.equal(response.status, 400);
  assert.equal(fetchCalled, false);
});
