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

function request(payload, method = "POST") {
  return handler(
    new Request("http://edge.test", {
      method,
      body: method === "POST" ? JSON.stringify(payload) : undefined,
    }),
  );
}

test("preflight succeeds without calling the database", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected fetch");
  };

  const response = await request(null, "OPTIONS");

  assert.equal(response.status, 204);
  assert.equal(fetchCalled, false);
});

test("rejects invalid ratings, extra fields, and oversized comments", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected fetch");
  };

  for (const payload of [
    { token, rating: 0, comment: "" },
    { token, rating: 6, comment: "" },
    { token, rating: 3, comment: "", order_id: "attacker-value" },
    { token, rating: 3, comment: "x".repeat(501) },
  ]) {
    const response = await request(payload);
    assert.equal(response.status, 400);
  }
  assert.equal(fetchCalled, false);
});

test("validates the token and submits only the permitted feedback fields", async () => {
  let rpcRequest;
  globalThis.fetch = async (url, options) => {
    rpcRequest = { url, options };
    return new Response(JSON.stringify({ ok: true, submitted: true }));
  };

  const response = await request({
    token,
    rating: 4,
    comment: "Pelayan ramah",
  });

  assert.equal(response.status, 200);
  assert.equal(
    rpcRequest.url,
    "http://supabase.test/rest/v1/rpc/submit_feedback",
  );
  assert.deepEqual(JSON.parse(rpcRequest.options.body), {
    p_token: token,
    p_rating: 4,
    p_private_comment: "Pelayan ramah",
  });
  assert.equal(
    rpcRequest.options.headers.Authorization,
    "Bearer test-service-role-key",
  );
  assert.deepEqual(await response.json(), { submitted: true });
});

test("returns a friendly conflict when feedback was already submitted", async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        ok: false,
        code: "FEEDBACK_ALREADY_SUBMITTED",
      }),
    );

  const response = await request({ token, rating: 4, comment: "" });
  const body = await response.json();

  assert.equal(response.status, 409);
  assert.equal(body.error.code, "FEEDBACK_ALREADY_SUBMITTED");
  assert.match(body.error.message, /sudah terkirim/i);
});

test("counts Unicode code points when enforcing the comment limit", async () => {
  let rpcCalled = false;
  globalThis.fetch = async () => {
    rpcCalled = true;
    return new Response(JSON.stringify({ ok: true, submitted: true }));
  };

  const response = await request({
    token,
    rating: 5,
    comment: "🍜".repeat(500),
  });

  assert.equal(response.status, 200);
  assert.equal(rpcCalled, true);
});
