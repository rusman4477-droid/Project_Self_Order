import assert from "node:assert/strict";
import test from "node:test";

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

const token = "00000000-0000-4000-8000-000000000001";

test("checks Midtrans status using database attempt details and applies the result", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    if (url.endsWith("/claim_midtrans_status_check")) {
      return new Response(
        JSON.stringify({
          ok: true,
          should_check: true,
          provider_order_id: "MK-181126-001-1",
          amount_rupiah: 26450,
        }),
      );
    }
    if (url === "https://api.sandbox.midtrans.com/v2/MK-181126-001-1/status") {
      assert.equal(
        options.headers.Authorization,
        `Basic ${btoa(`${serverKey}:`)}`,
      );
      return new Response(
        JSON.stringify({
          order_id: "MK-181126-001-1",
          transaction_id: "20000000-0000-4000-8000-000000000001",
          transaction_status: "settlement",
          status_code: "200",
          gross_amount: "26450.00",
          currency: "IDR",
          payment_type: "qris",
          fraud_status: "accept",
        }),
      );
    }
    if (url.endsWith("/apply_midtrans_payment_status")) {
      const body = JSON.parse(options.body);
      assert.equal(body.p_provider_status, "settlement");
      assert.equal(body.p_amount_rupiah, 26450);
      return new Response(
        JSON.stringify({ ok: true, payment_status: "lunas" }),
      );
    }
    throw new Error(`unexpected request ${url}`);
  };

  const response = await handler(
    new Request("http://edge.test", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.payment_status, "lunas");
  assert.equal(requests.length, 3);
  assert.equal(JSON.stringify(body).includes(serverKey), false);
});

test("returns rate limit without contacting Midtrans", async () => {
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount += 1;
    return new Response(
      JSON.stringify({
        ok: false,
        code: "RATE_LIMITED",
        retry_after_seconds: 7,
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

  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "7");
  assert.equal(body.retry_after_seconds, 7);
  assert.equal(fetchCount, 1);
});

test("does not apply a Midtrans status with a mismatched amount", async () => {
  let rpcCount = 0;
  globalThis.fetch = async (url) => {
    rpcCount += 1;
    if (url.endsWith("/claim_midtrans_status_check")) {
      return new Response(
        JSON.stringify({
          ok: true,
          should_check: true,
          provider_order_id: "MK-181126-001-1",
          amount_rupiah: 26450,
        }),
      );
    }
    return new Response(
      JSON.stringify({
        order_id: "MK-181126-001-1",
        transaction_id: "20000000-0000-4000-8000-000000000001",
        transaction_status: "settlement",
        status_code: "200",
        gross_amount: "26451.00",
        currency: "IDR",
        payment_type: "qris",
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

  assert.equal(response.status, 502);
  assert.equal(body.error, "MIDTRANS_RESPONSE_INVALID");
  assert.equal(rpcCount, 2);
});

test("status pending (201) valid: tidak lagi dibalas 502 dan diteruskan ke database", async () => {
  let applied = null;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith("/claim_midtrans_status_check")) {
      return new Response(JSON.stringify({ ok: true, should_check: true, provider_order_id: "MK-181126-001-1", amount_rupiah: 26450 }));
    }
    if (url === "https://api.sandbox.midtrans.com/v2/MK-181126-001-1/status") {
      return new Response(JSON.stringify({ status_code: "201", order_id: "MK-181126-001-1", transaction_id: "t", transaction_status: "pending", gross_amount: "26450.00", currency: "IDR", payment_type: "gopay" }));
    }
    if (url.endsWith("/apply_midtrans_payment_status")) {
      applied = JSON.parse(options.body);
      return new Response(JSON.stringify({ ok: true, payment_status: "menunggu_pembayaran" }));
    }
    throw new Error(`unexpected request ${url}`);
  };
  const response = await handler(new Request("http://edge.test", { method: "POST", body: JSON.stringify({ token }) }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).payment_status, "menunggu_pembayaran");
  assert.equal(applied.p_provider_status, "pending");
});

test("kegagalan validasi mencatat nama field penyebab, bukan nilainya", async () => {
  const logs = [];
  const original = console.error; console.error = (...a) => logs.push(a);
  globalThis.fetch = async (url) => {
    if (url.endsWith("/claim_midtrans_status_check")) {
      return new Response(JSON.stringify({ ok: true, should_check: true, provider_order_id: "MK-181126-001-1", amount_rupiah: 26450 }));
    }
    return new Response(JSON.stringify({ status_code: "200", order_id: "MK-181126-001-1", transaction_id: "t", transaction_status: "settlement", gross_amount: "99999.00", currency: "IDR", payment_type: "gopay" }));
  };
  const response = await handler(new Request("http://edge.test", { method: "POST", body: JSON.stringify({ token }) }));
  console.error = original;
  assert.equal(response.status, 502);
  const logged = JSON.stringify(logs);
  assert.match(logged, /"failed_fields":\["gross_amount"\]/);
  assert.equal(logged.includes("99999"), false);
});
