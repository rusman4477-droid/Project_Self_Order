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

const token = "00000000-0000-4000-8000-000000000001";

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

test("rejects malformed or extra customer data before the database call", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected fetch");
  };

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token, table_id: "attacker-selected-table" }),
    }),
  );

  assert.equal(response.status, 400);
  assert.equal(fetchCalled, false);
});

test("sends the token to the protected database function and returns its outcome", async () => {
  let rpcRequest;
  globalThis.fetch = async (url, options) => {
    rpcRequest = { url, options };
    return new Response(
      JSON.stringify({
        ok: true,
        outcome: "created",
        status: "baru",
        retry_after_seconds: 120,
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
  assert.equal(
    rpcRequest.url,
    "http://supabase.test/rest/v1/rpc/create_waiter_call",
  );
  assert.deepEqual(JSON.parse(rpcRequest.options.body), { p_token: token });
  assert.equal(
    rpcRequest.options.headers.Authorization,
    "Bearer test-service-role-key",
  );
  assert.deepEqual(body, {
    outcome: "created",
    status: "baru",
    retry_after_seconds: 120,
  });
});

test("returns cooldown and active-call outcomes without creating another call", async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        ok: true,
        outcome: "cooldown",
        retry_after_seconds: 47,
      }),
    );

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );

  assert.deepEqual(await response.json(), {
    outcome: "cooldown",
    status: null,
    retry_after_seconds: 47,
  });

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        ok: true,
        outcome: "already_active",
        status: "diterima",
      }),
    );
  const activeResponse = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );

  assert.deepEqual(await activeResponse.json(), {
    outcome: "already_active",
    status: "diterima",
    retry_after_seconds: null,
  });
});

test("surfaces inactive orders and rejects malformed database responses", async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ ok: false, code: "ORDER_NOT_ACTIVE" }),
    );
  const inactive = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );
  assert.equal(inactive.status, 409);
  assert.equal((await inactive.json()).error.code, "ORDER_NOT_ACTIVE");

  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true }));
  const invalid = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );
  assert.equal(invalid.status, 500);
});
