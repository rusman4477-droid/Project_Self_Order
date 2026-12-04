const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const jwtPattern = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const maximumPasswordLength = 128;
const minimumPasswordLength = 12;

type StaffProfile = {
  user_id: string;
  is_active: boolean;
};

type AuthUser = {
  id: string;
  email: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function response(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function errorResponse(code: string, status: number): Response {
  return response({ error: { code } }, status);
}

function hasExactKeys(
  value: Record<string, unknown>,
  keys: string[],
): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return (
    actual.length === expected.length &&
    actual.every((key, index) => key === expected[index])
  );
}

function readAuthUser(value: unknown): AuthUser | null {
  if (!isRecord(value)) return null;
  const candidate = isRecord(value.user) ? value.user : value;
  if (
    typeof candidate.id !== "string" ||
    !uuidPattern.test(candidate.id) ||
    typeof candidate.email !== "string"
  ) {
    return null;
  }
  return { id: candidate.id, email: candidate.email };
}

function serviceHeaders(serviceRoleKey: string): HeadersInit {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };
}

async function authenticateAdmin(
  supabaseUrl: string,
  anonKey: string,
  accessToken: string,
): Promise<"admin" | "unauthorized" | "forbidden"> {
  const baseUrl = supabaseUrl.replace(/\/+$/, "");
  const authResponse = await fetch(`${baseUrl}/auth/v1/user`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (authResponse.status === 401 || authResponse.status === 403) {
    return "unauthorized";
  }
  if (!authResponse.ok) {
    throw new Error(`Auth user verification returned ${authResponse.status}`);
  }

  const roleResponse = await fetch(`${baseUrl}/rest/v1/rpc/is_admin`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  if (roleResponse.status === 401) return "unauthorized";
  if (roleResponse.status === 403) return "forbidden";
  if (!roleResponse.ok) {
    throw new Error(`Admin role verification returned ${roleResponse.status}`);
  }
  return (await roleResponse.json()) === true ? "admin" : "forbidden";
}

async function readStaffProfiles(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<StaffProfile[]> {
  const url = new URL(`${supabaseUrl.replace(/\/+$/, "")}/rest/v1/staff_profiles`);
  url.searchParams.set("role", "eq.staf");
  url.searchParams.set("select", "user_id,is_active");
  url.searchParams.set("order", "created_at.asc,user_id.asc");
  const result = await fetch(url, { headers: serviceHeaders(serviceRoleKey) });
  if (!result.ok) {
    throw new Error(`Staff profile lookup returned ${result.status}`);
  }
  const data: unknown = await result.json();
  if (!Array.isArray(data)) {
    throw new Error("Staff profile lookup returned invalid data");
  }
  const profiles: StaffProfile[] = [];
  for (const row of data) {
    if (
      !isRecord(row) ||
      typeof row.user_id !== "string" ||
      !uuidPattern.test(row.user_id) ||
      typeof row.is_active !== "boolean"
    ) {
      throw new Error("Staff profile lookup returned invalid data");
    }
    profiles.push({ user_id: row.user_id, is_active: row.is_active });
  }
  return profiles;
}

async function listAuthUsers(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<Map<string, AuthUser>> {
  const baseUrl = supabaseUrl.replace(/\/+$/, "");
  const users = new Map<string, AuthUser>();
  const pageSize = 1000;

  for (let page = 1; page <= 100; page += 1) {
    const url = new URL(`${baseUrl}/auth/v1/admin/users`);
    url.searchParams.set("page", String(page));
    url.searchParams.set("per_page", String(pageSize));
    const result = await fetch(url, { headers: serviceHeaders(serviceRoleKey) });
    if (!result.ok) {
      throw new Error(`Auth user listing returned ${result.status}`);
    }

    const body: unknown = await result.json();
    if (!isRecord(body) || !Array.isArray(body.users)) {
      throw new Error("Auth user listing returned invalid data");
    }

    for (const value of body.users) {
      const user = readAuthUser(value);
      if (user) users.set(user.id, user);
    }
    if (body.users.length < pageSize) return users;
  }

  throw new Error("Auth user listing exceeded the supported page count");
}

async function listStaff(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<Response> {
  const profiles = await readStaffProfiles(supabaseUrl, serviceRoleKey);
  const authUsers = await listAuthUsers(supabaseUrl, serviceRoleKey);
  const staff = profiles.map((profile) => {
    const user = authUsers.get(profile.user_id);
    if (!user) throw new Error("A staff profile has no Auth user");
    return {
      user_id: profile.user_id,
      email: user.email,
      is_active: profile.is_active,
    };
  });

  return response({ staff }, 200);
}

async function createStaff(
  supabaseUrl: string,
  serviceRoleKey: string,
  email: string,
  password: string,
): Promise<Response> {
  const baseUrl = supabaseUrl.replace(/\/+$/, "");
  const createResponse = await fetch(`${baseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders(serviceRoleKey),
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
    }),
  });

  if (!createResponse.ok) {
    if (createResponse.status === 422 || createResponse.status === 409) {
      return errorResponse("ACCOUNT_ALREADY_EXISTS", 409);
    }
    throw new Error(`Auth user creation returned ${createResponse.status}`);
  }

  const user = readAuthUser(await createResponse.json());
  if (!user) throw new Error("Auth user creation returned invalid data");

  const profileResponse = await fetch(`${baseUrl}/rest/v1/staff_profiles`, {
    method: "POST",
    headers: {
      ...serviceHeaders(serviceRoleKey),
      Prefer: "return=minimal",
    },
    body: JSON.stringify({
      user_id: user.id,
      role: "staf",
      is_active: true,
    }),
  });
  if (!profileResponse.ok) {
    const rollback = await fetch(
      `${baseUrl}/auth/v1/admin/users/${encodeURIComponent(user.id)}`,
      {
        method: "DELETE",
        headers: serviceHeaders(serviceRoleKey),
      },
    );
    if (!rollback.ok) {
      console.error("manage-staff could not remove an unprofiled Auth user", {
        status: rollback.status,
      });
    }
    throw new Error(`Staff profile creation returned ${profileResponse.status}`);
  }

  return response(
    {
      staff: {
        user_id: user.id,
        email: user.email,
        is_active: true,
      },
    },
    201,
  );
}

async function findActiveStaffProfile(
  supabaseUrl: string,
  serviceRoleKey: string,
  userId: string,
): Promise<StaffProfile | null> {
  const url = new URL(
    `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/staff_profiles`,
  );
  url.searchParams.set("user_id", `eq.${userId}`);
  url.searchParams.set("role", "eq.staf");
  url.searchParams.set("select", "user_id,is_active");
  url.searchParams.set("limit", "1");
  const result = await fetch(url, { headers: serviceHeaders(serviceRoleKey) });
  if (!result.ok) {
    throw new Error(`Staff profile lookup returned ${result.status}`);
  }
  const data: unknown = await result.json();
  if (!Array.isArray(data)) {
    throw new Error("Staff profile lookup returned invalid data");
  }
  const profile = data[0];
  if (profile === undefined) return null;
  if (
    !isRecord(profile) ||
    profile.user_id !== userId ||
    typeof profile.is_active !== "boolean"
  ) {
    throw new Error("Staff profile lookup returned invalid data");
  }
  return { user_id: profile.user_id, is_active: profile.is_active };
}

async function updateAuthUser(
  supabaseUrl: string,
  serviceRoleKey: string,
  userId: string,
  attributes: Record<string, string>,
): Promise<Response> {
  return fetch(
    `${supabaseUrl.replace(/\/+$/, "")}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
    {
      method: "PUT",
      headers: serviceHeaders(serviceRoleKey),
      body: JSON.stringify(attributes),
    },
  );
}

async function updateStaffProfile(
  supabaseUrl: string,
  serviceRoleKey: string,
  userId: string,
  isActive: boolean,
): Promise<boolean> {
  const url = new URL(
    `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/staff_profiles`,
  );
  url.searchParams.set("user_id", `eq.${userId}`);
  url.searchParams.set("role", "eq.staf");
  const result = await fetch(url, {
    method: "PATCH",
    headers: {
      ...serviceHeaders(serviceRoleKey),
      Prefer: "return=representation",
    },
    body: JSON.stringify({ is_active: isActive }),
  });
  if (!result.ok) {
    throw new Error(`Staff profile update returned ${result.status}`);
  }
  const data: unknown = await result.json();
  if (!Array.isArray(data)) {
    throw new Error("Staff profile update returned invalid data");
  }
  return data.length === 1;
}

async function deactivateStaff(
  supabaseUrl: string,
  serviceRoleKey: string,
  userId: string,
): Promise<Response> {
  const profile = await findActiveStaffProfile(
    supabaseUrl,
    serviceRoleKey,
    userId,
  );
  if (!profile) return errorResponse("STAFF_NOT_FOUND", 404);
  if (!profile.is_active) return errorResponse("STAFF_ALREADY_INACTIVE", 409);

  const authUpdate = await updateAuthUser(
    supabaseUrl,
    serviceRoleKey,
    userId,
    { ban_duration: "876000h" },
  );
  if (!authUpdate.ok) {
    throw new Error(`Auth user ban returned ${authUpdate.status}`);
  }

  try {
    const updated = await updateStaffProfile(
      supabaseUrl,
      serviceRoleKey,
      userId,
      false,
    );
    if (!updated) throw new Error("Staff profile was not updated");
  } catch (error) {
    const rollback = await updateAuthUser(
      supabaseUrl,
      serviceRoleKey,
      userId,
      { ban_duration: "none" },
    );
    if (!rollback.ok) {
      console.error("manage-staff could not roll back a staff account ban", {
        status: rollback.status,
      });
    }
    throw error;
  }

  return response({ ok: true }, 200);
}

async function resetStaffPassword(
  supabaseUrl: string,
  serviceRoleKey: string,
  userId: string,
  password: string,
): Promise<Response> {
  const profile = await findActiveStaffProfile(
    supabaseUrl,
    serviceRoleKey,
    userId,
  );
  if (!profile) return errorResponse("STAFF_NOT_FOUND", 404);
  if (!profile.is_active) return errorResponse("STAFF_INACTIVE", 409);

  const result = await updateAuthUser(
    supabaseUrl,
    serviceRoleKey,
    userId,
    { password },
  );
  if (!result.ok) {
    throw new Error(`Auth password update returned ${result.status}`);
  }
  return response({ ok: true }, 200);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return errorResponse("INVALID_REQUEST", 405);
  }

  const accessToken = request.headers.get("authorization")?.match(jwtPattern)?.[1];
  if (!accessToken) return errorResponse("UNAUTHORIZED", 401);

  let payload: unknown;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 8192) {
      return errorResponse("INVALID_REQUEST", 400);
    }
    payload = JSON.parse(rawBody);
  } catch {
    return errorResponse("INVALID_REQUEST", 400);
  }
  if (!isRecord(payload) || typeof payload.action !== "string") {
    return errorResponse("INVALID_REQUEST", 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error("manage-staff is missing required server configuration");
    return errorResponse("INTERNAL_ERROR", 500);
  }

  try {
    const authorization = await authenticateAdmin(
      supabaseUrl,
      anonKey,
      accessToken,
    );
    if (authorization === "unauthorized") {
      return errorResponse("UNAUTHORIZED", 401);
    }
    if (authorization !== "admin") {
      return errorResponse("FORBIDDEN", 403);
    }

    if (payload.action === "list" && hasExactKeys(payload, ["action"])) {
      return await listStaff(supabaseUrl, serviceRoleKey);
    }

    if (
      payload.action === "create" &&
      hasExactKeys(payload, ["action", "email", "password"]) &&
      typeof payload.email === "string" &&
      typeof payload.password === "string"
    ) {
      const email = payload.email.trim().toLowerCase();
      if (
        email.length > 254 ||
        !emailPattern.test(email) ||
        payload.password.length < minimumPasswordLength ||
        payload.password.length > maximumPasswordLength
      ) {
        return errorResponse("INVALID_REQUEST", 400);
      }
      return await createStaff(
        supabaseUrl,
        serviceRoleKey,
        email,
        payload.password,
      );
    }

    if (
      payload.action === "deactivate" &&
      hasExactKeys(payload, ["action", "user_id"]) &&
      typeof payload.user_id === "string" &&
      uuidPattern.test(payload.user_id)
    ) {
      return await deactivateStaff(
        supabaseUrl,
        serviceRoleKey,
        payload.user_id,
      );
    }

    if (
      payload.action === "reset_password" &&
      hasExactKeys(payload, ["action", "user_id", "password"]) &&
      typeof payload.user_id === "string" &&
      uuidPattern.test(payload.user_id) &&
      typeof payload.password === "string" &&
      payload.password.length >= minimumPasswordLength &&
      payload.password.length <= maximumPasswordLength
    ) {
      return await resetStaffPassword(
        supabaseUrl,
        serviceRoleKey,
        payload.user_id,
        payload.password,
      );
    }

    return errorResponse("INVALID_REQUEST", 400);
  } catch (error) {
    console.error("manage-staff request failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return errorResponse("INTERNAL_ERROR", 500);
  }
});
