const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const tokenPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const errorMessages: Record<string, string> = {
  INVALID_REQUEST: "Permintaan panggilan pelayan tidak valid.",
  ORDER_NOT_FOUND: "Pesanan tidak ditemukan. Periksa tautan status pesanan.",
  ORDER_NOT_ACTIVE: "Pesanan ini sudah tidak aktif dan tidak dapat memanggil pelayan.",
  INTERNAL_ERROR: "Panggilan pelayan belum dapat dikirim. Coba lagi.",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function response(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function errorResponse(code: string, status: number): Response {
  return response(
    {
      error: {
        code,
        message: errorMessages[code] ?? errorMessages.INTERNAL_ERROR,
      },
    },
    status,
  );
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
    console.error("create-waiter-call is missing required server configuration");
    return errorResponse("INTERNAL_ERROR", 500);
  }

  try {
    const rpcResponse = await fetch(
      `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/create_waiter_call`,
      {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_token: payload.token }),
      },
    );

    if (!rpcResponse.ok) {
      console.error("create-waiter-call database call failed", {
        status: rpcResponse.status,
      });
      return errorResponse("INTERNAL_ERROR", 500);
    }

    const result: unknown = await rpcResponse.json();
    if (!isRecord(result) || typeof result.ok !== "boolean") {
      console.error("create-waiter-call database returned an invalid response");
      return errorResponse("INTERNAL_ERROR", 500);
    }
    if (!result.ok) {
      const code =
        typeof result.code === "string" ? result.code : "INTERNAL_ERROR";
      return errorResponse(
        code,
        code === "ORDER_NOT_FOUND" ? 404 : code === "ORDER_NOT_ACTIVE" ? 409 : 500,
      );
    }

    if (
      result.outcome !== "created" &&
      result.outcome !== "already_active" &&
      result.outcome !== "cooldown"
    ) {
      console.error("create-waiter-call database returned an unknown outcome");
      return errorResponse("INTERNAL_ERROR", 500);
    }

    if (
      result.outcome === "created" &&
      !isPositiveInteger(result.retry_after_seconds)
    ) {
      console.error("create-waiter-call database returned an invalid cooldown");
      return errorResponse("INTERNAL_ERROR", 500);
    }
    if (
      result.outcome === "cooldown" &&
      !isPositiveInteger(result.retry_after_seconds)
    ) {
      console.error("create-waiter-call database returned an invalid cooldown");
      return errorResponse("INTERNAL_ERROR", 500);
    }

    return response(
      {
        outcome: result.outcome,
        status:
          result.status === "baru" || result.status === "diterima"
            ? result.status
            : null,
        retry_after_seconds:
          result.outcome === "created" || result.outcome === "cooldown"
            ? result.retry_after_seconds
            : null,
      },
      200,
    );
  } catch (error) {
    console.error("create-waiter-call database request failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return errorResponse("INTERNAL_ERROR", 500);
  }
});
