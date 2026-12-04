import assert from "node:assert/strict";
import test from "node:test";

let handler;
const environment = {
  SUPABASE_URL: "http://supabase.test",
  SUPABASE_ANON_KEY: "test-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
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

const adminToken = "header.payload.signature";
const staffId = "00000000-0000-4000-8000-000000000001";

function request(body, authorization = `Bearer ${adminToken}`) {
  return new Request("http://edge.test", {
    method: "POST",
    headers: {
      authorization,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function adminResponses() {
  return async (url) => {
    if (url.endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: staffId }));
    if (url.endsWith("/rest/v1/rpc/is_admin")) return new Response("true");
    throw new Error(`Unexpected request: ${url}`);
  };
}

test("rejects requests without a bearer token before calling Supabase", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("unexpected fetch");
  };

  const result = await handler(request({ action: "list" }, ""));
  assert.equal(result.status, 401);
  assert.equal((await result.json()).error.code, "UNAUTHORIZED");
  assert.equal(fetchCalled, false);
});

test("rejects non-admin users before using the service role", async () => {
  let serviceRoleUsed = false;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: staffId }));
    if (url.endsWith("/rest/v1/rpc/is_admin")) return new Response("false");
    if (options.headers.Authorization.includes("test-service-role-key")) {
      serviceRoleUsed = true;
    }
    throw new Error("unexpected privileged request");
  };

  const result = await handler(request({ action: "list" }));
  assert.equal(result.status, 403);
  assert.equal((await result.json()).error.code, "FORBIDDEN");
  assert.equal(serviceRoleUsed, false);
});

test("creates a confirmed staff Auth user and a single staff profile", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: staffId }));
    }
    if (String(url).endsWith("/rest/v1/rpc/is_admin")) {
      return new Response("true");
    }
    if (String(url).endsWith("/auth/v1/admin/users") && options.method === "POST") {
      return new Response(
        JSON.stringify({ id: staffId, email: "crew@example.test" }),
        { status: 201 },
      );
    }
    if (String(url).endsWith("/rest/v1/staff_profiles")) {
      return new Response(null, { status: 201 });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const result = await handler(
    request({
      action: "create",
      email: "Crew@Example.Test",
      password: "strong-test-password",
    }),
  );
  const body = await result.json();
  const authCreate = calls.find(
    ({ url, options }) =>
      url.endsWith("/auth/v1/admin/users") && options.method === "POST",
  );
  const profileCreate = calls.find(
    ({ url, options }) =>
      url.endsWith("/rest/v1/staff_profiles") && options.method === "POST",
  );

  assert.equal(result.status, 201);
  assert.deepEqual(body.staff, {
    user_id: staffId,
    email: "crew@example.test",
    is_active: true,
  });
  assert.equal("password" in body, false);
  assert.deepEqual(JSON.parse(authCreate.options.body), {
    email: "crew@example.test",
    password: "strong-test-password",
    email_confirm: true,
  });
  assert.deepEqual(JSON.parse(profileCreate.options.body), {
    user_id: staffId,
    role: "staf",
    is_active: true,
  });
});

test("lists only staff profiles and returns their Auth email", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const target = String(url);
    calls.push({ target, options });
    if (target.endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: staffId }));
    }
    if (target.endsWith("/rest/v1/rpc/is_admin")) return new Response("true");
    if (target.includes("/rest/v1/staff_profiles?")) {
      return new Response(
        JSON.stringify([{ user_id: staffId, is_active: true }]),
      );
    }
    if (target.includes("/auth/v1/admin/users?")) {
      return new Response(
        JSON.stringify({
          users: [{ id: staffId, email: "crew@example.test" }],
        }),
      );
    }
    throw new Error(`Unexpected request: ${target}`);
  };

  const result = await handler(request({ action: "list" }));
  const body = await result.json();
  const serviceCall = calls.find(({ options }) =>
    options.headers.Authorization.includes("test-service-role-key"),
  );

  assert.equal(result.status, 200);
  assert.deepEqual(body.staff, [
    { user_id: staffId, email: "crew@example.test", is_active: true },
  ]);
  assert.equal(serviceCall.options.headers.apikey, "test-service-role-key");
});

test("deactivates an account in Auth and in its role profile", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const target = String(url);
    calls.push({ target, options });
    if (target.endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: staffId }));
    }
    if (target.endsWith("/rest/v1/rpc/is_admin")) return new Response("true");
    if (target.includes("/rest/v1/staff_profiles?") && options.method === "PATCH") {
      return new Response(JSON.stringify([{ user_id: staffId }]));
    }
    if (target.includes("/rest/v1/staff_profiles?")) {
      return new Response(JSON.stringify([{ user_id: staffId, is_active: true }]));
    }
    if (target.endsWith(`/auth/v1/admin/users/${staffId}`)) {
      return new Response(JSON.stringify({ id: staffId }));
    }
    throw new Error(`Unexpected request: ${target}`);
  };

  const result = await handler(
    request({ action: "deactivate", user_id: staffId }),
  );

  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { ok: true });
  const authBan = calls.find(
    ({ target, options }) =>
      target.endsWith(`/auth/v1/admin/users/${staffId}`) &&
      options.method === "PUT",
  );
  assert.deepEqual(JSON.parse(authBan.options.body), {
    ban_duration: "876000h",
  });
});

test("resets a password without returning it to the caller", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const target = String(url);
    calls.push({ target, options });
    if (target.endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: staffId }));
    }
    if (target.endsWith("/rest/v1/rpc/is_admin")) return new Response("true");
    if (target.includes("/rest/v1/staff_profiles?")) {
      return new Response(JSON.stringify([{ user_id: staffId, is_active: true }]));
    }
    if (target.endsWith(`/auth/v1/admin/users/${staffId}`)) {
      return new Response(JSON.stringify({ id: staffId }));
    }
    throw new Error(`Unexpected request: ${target}`);
  };

  const result = await handler(
    request({
      action: "reset_password",
      user_id: staffId,
      password: "new-strong-test-password",
    }),
  );
  const body = await result.json();
  const update = calls.find(
    ({ target, options }) =>
      target.endsWith(`/auth/v1/admin/users/${staffId}`) &&
      options.method === "PUT",
  );

  assert.equal(result.status, 200);
  assert.deepEqual(body, { ok: true });
  assert.equal("password" in body, false);
  assert.deepEqual(JSON.parse(update.options.body), {
    password: "new-strong-test-password",
  });
});

test("rejects short passwords and extra fields before privileged requests", async () => {
  globalThis.fetch = adminResponses();
  const result = await handler(
    request({
      action: "create",
      email: "crew@example.test",
      password: "short",
      role: "admin",
    }),
  );

  assert.equal(result.status, 400);
  assert.equal((await result.json()).error.code, "INVALID_REQUEST");
});
