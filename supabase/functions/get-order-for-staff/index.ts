import { getMidtransMode } from "../_shared/midtrans-mode.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const jwtPattern = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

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

async function callRpc(
  supabaseUrl: string,
  anonKey: string,
  accessToken: string,
  orderId: string,
): Promise<Response> {
  return fetch(
    `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/get_order_receipt_for_staff`,
    {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_order_id: orderId }),
    },
  );
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== "POST") return errorResponse("INVALID_REQUEST", 405);

  const authorization = request.headers.get("authorization") ?? "";
  const accessToken = authorization.match(jwtPattern)?.[1];
  if (!accessToken) return errorResponse("UNAUTHORIZED", 401);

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
    typeof payload.order_id !== "string" ||
    !uuidPattern.test(payload.order_id)
  ) {
    return errorResponse("INVALID_REQUEST", 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const midtransMode = getMidtransMode(Deno.env.get("MIDTRANS_SERVER_KEY"));
  if (!supabaseUrl || !anonKey || !midtransMode) {
    console.error(
      "get-order-for-staff is missing required server configuration",
    );
    return errorResponse("INTERNAL_ERROR", 500);
  }

  try {
    const result = await callRpc(
      supabaseUrl,
      anonKey,
      accessToken,
      payload.order_id,
    );
    if (result.status === 401 || result.status === 403) {
      return errorResponse("FORBIDDEN", 403);
    }
    if (!result.ok) {
      throw new Error(`Staff receipt function returned ${result.status}`);
    }

    const body: unknown = await result.json();
    if (!isRecord(body) || typeof body.ok !== "boolean") {
      throw new Error("Database returned an invalid staff receipt response");
    }
    if (!body.ok) {
      const code = typeof body.code === "string" ? body.code : "INTERNAL_ERROR";
      const status =
        code === "ORDER_NOT_FOUND"
          ? 404
          : code === "RECEIPT_NOT_AVAILABLE"
            ? 409
            : 500;
      return errorResponse(code, status);
    }
    if (
      !isRecord(body.order) ||
      typeof body.order.order_number !== "string" ||
      typeof body.order.payment_status !== "string" ||
      (body.order.kitchen_status !== null &&
        typeof body.order.kitchen_status !== "string") ||
      (body.order.cancel_reason !== null &&
        typeof body.order.cancel_reason !== "string") ||
      (body.order.cancel_note !== null &&
        typeof body.order.cancel_note !== "string") ||
      !isRecord(body.order.receipt)
    ) {
      throw new Error("Database returned an incomplete staff receipt");
    }

    return response(
      {
        order: {
          order_number: body.order.order_number,
          payment_status: body.order.payment_status,
          kitchen_status: body.order.kitchen_status,
          cancel_reason: body.order.cancel_reason,
          cancel_note: body.order.cancel_note,
          receipt: body.order.receipt,
        },
        sandbox_mode: midtransMode === "sandbox",
      },
      200,
    );
  } catch (error) {
    console.error("get-order-for-staff failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return errorResponse("INTERNAL_ERROR", 500);
  }
});
