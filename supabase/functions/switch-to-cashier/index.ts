const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const tokenPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

async function switchToCashier(
  supabaseUrl: string,
  serviceRoleKey: string,
  token: string,
): Promise<unknown> {
  const result = await fetch(
    `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/switch_order_to_cashier`,
    {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_token: token }),
    },
  );
  if (!result.ok) {
    throw new Error(`Database function returned ${result.status}`);
  }
  return result.json();
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return errorResponse("INVALID_REQUEST", 405);
  }

  let payload: unknown;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 4096) {
      return errorResponse("INVALID_REQUEST", 400);
    }
    payload = JSON.parse(rawBody);
  } catch {
    return errorResponse("INVALID_REQUEST", 400);
  }
  if (
    !isRecord(payload) ||
    Object.keys(payload).length !== 1 ||
    typeof payload.token !== "string" ||
    !tokenPattern.test(payload.token)
  ) {
    return errorResponse("INVALID_REQUEST", 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "switch-to-cashier is missing required server configuration",
    );
    return errorResponse("INTERNAL_ERROR", 500);
  }

  try {
    const result = await switchToCashier(
      supabaseUrl,
      serviceRoleKey,
      payload.token,
    );
    if (!isRecord(result) || typeof result.ok !== "boolean") {
      throw new Error("Database returned an invalid payment-method response");
    }
    if (!result.ok) {
      const code =
        typeof result.code === "string" ? result.code : "INTERNAL_ERROR";
      const statuses: Record<string, number> = {
        ORDER_NOT_FOUND: 404,
        ORDER_NOT_PAYABLE: 409,
        ORDER_EXPIRED: 410,
        PAYMENT_METHOD_DISABLED: 422,
        ATTEMPT_IN_PROGRESS: 409,
      };
      return errorResponse(code, statuses[code] ?? 500);
    }
    if (result.payment_method !== "kasir") {
      throw new Error("Database did not confirm the cashier payment method");
    }
    return response({ payment_method: "kasir" }, 200);
  } catch (error) {
    console.error("switch-to-cashier failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return errorResponse("INTERNAL_ERROR", 500);
  }
});
