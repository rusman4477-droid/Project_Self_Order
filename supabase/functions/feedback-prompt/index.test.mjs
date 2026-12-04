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

test("rejects malformed actions and extra customer data", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected fetch");
  };

  for (const payload of [
    { token, action: "read" },
    { token, action: "check", comment: "must not be accepted" },
    { token: "not-a-token", action: "dismiss" },
  ]) {
    const response = await request(payload);
    assert.equal(response.status, 400);
  }
  assert.equal(fetchCalled, false);
});

test("calls the matching protected RPC and returns the prompt state", async () => {
  let rpcName;
  globalThis.fetch = async (url) => {
    rpcName = url.split("/").pop();
    return new Response(
      JSON.stringify({
        ok: true,
        show_prompt: true,
        feedback_submitted: false,
      }),
    );
  };

  const response = await request({ token, action: "check" });

  assert.equal(response.status, 200);
  assert.equal(rpcName, "get_feedback_prompt_by_token");
  assert.deepEqual(await response.json(), {
    show_prompt: true,
    feedback_submitted: false,
  });
});

test("records a dismissal without exposing feedback contents", async () => {
  let rpcName;
  globalThis.fetch = async (url) => {
    rpcName = url.split("/").pop();
    return new Response(JSON.stringify({ ok: true, dismissed: true }));
  };

  const response = await request({ token, action: "dismiss" });

  assert.equal(response.status, 200);
  assert.equal(rpcName, "dismiss_feedback_prompt_by_token");
  assert.deepEqual(await response.json(), {
    dismissed: true,
    feedback_submitted: false,
  });
});
