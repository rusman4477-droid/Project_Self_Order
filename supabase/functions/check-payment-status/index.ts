import {
  getMidtransFingerprint,
  isSuccessfulMidtransTransaction,
  makeNotificationSummary,
  parseMidtransTransaction,
  requestMidtrans,
  validateMidtransStatusResponse,
} from "../_shared/midtrans.ts";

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

function jsonResponse(body: unknown, status: number, headers = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      ...headers,
      "Content-Type": "application/json",
    },
  });
}

async function callRpc(
  supabaseUrl: string,
  serviceRoleKey: string,
  functionName: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  const result = await fetch(
    `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/${functionName}`,
    {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
  if (!result.ok) {
    throw new Error(
      `Database function ${functionName} returned ${result.status}`,
    );
  }
  return result.json();
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "INVALID_REQUEST" }, 405);
  }

  let payload: unknown;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 4096) {
      return jsonResponse({ error: "INVALID_REQUEST" }, 400);
    }
    payload = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: "INVALID_REQUEST" }, 400);
  }
  if (
    !isRecord(payload) ||
    Object.keys(payload).length !== 1 ||
    typeof payload.token !== "string" ||
    !tokenPattern.test(payload.token)
  ) {
    return jsonResponse({ error: "INVALID_REQUEST" }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const serverKey = Deno.env.get("MIDTRANS_SERVER_KEY");
  if (!supabaseUrl || !serviceRoleKey || !serverKey) {
    console.error(
      "check-payment-status is missing required server configuration",
    );
    return jsonResponse({ error: "INTERNAL_ERROR" }, 500);
  }

  try {
    const claim = await callRpc(
      supabaseUrl,
      serviceRoleKey,
      "claim_midtrans_status_check",
      { p_token: payload.token },
    );
    if (!isRecord(claim) || typeof claim.ok !== "boolean") {
      throw new Error("Database returned an invalid status-check claim");
    }
    if (!claim.ok) {
      const code =
        typeof claim.code === "string" ? claim.code : "INTERNAL_ERROR";
      if (code === "RATE_LIMITED") {
        const retryAfter =
          typeof claim.retry_after_seconds === "number" &&
          Number.isInteger(claim.retry_after_seconds)
            ? claim.retry_after_seconds
            : 10;
        return jsonResponse(
          { error: code, retry_after_seconds: retryAfter },
          429,
          { "Retry-After": String(retryAfter) },
        );
      }
      const statuses: Record<string, number> = {
        ORDER_NOT_FOUND: 404,
        NOT_QRIS_ORDER: 422,
        ORDER_NOT_CHECKABLE: 409,
        NO_PAYMENT_ATTEMPT: 409,
      };
      return jsonResponse({ error: code }, statuses[code] ?? 500);
    }
    if (claim.should_check === false) {
      return jsonResponse({ payment_status: claim.payment_status }, 200);
    }
    if (
      typeof claim.provider_order_id !== "string" ||
      typeof claim.amount_rupiah !== "number" ||
      !Number.isSafeInteger(claim.amount_rupiah)
    ) {
      throw new Error("Database returned an incomplete payment-check claim");
    }

    const statusResponse = await requestMidtrans(
      `/v2/${encodeURIComponent(claim.provider_order_id)}/status`,
      { method: "GET" },
      serverKey,
    );
    if (!statusResponse.ok) {
      console.error("Midtrans status request failed", {
        status: statusResponse.status,
      });
      return jsonResponse({ error: "MIDTRANS_REQUEST_FAILED" }, 502);
    }

    const transaction = parseMidtransTransaction(await statusResponse.json());
    const validation = validateMidtransStatusResponse(transaction, {
      orderId: claim.provider_order_id,
      amountRupiah: claim.amount_rupiah,
    });
    if (!transaction || !validation.ok) {
      console.error("Midtrans status response did not match the payment attempt", {
        failed_fields: validation.ok ? [] : validation.failedFields,
        status_code:
          typeof transaction?.status_code === "string"
            ? transaction.status_code
            : null,
        transaction_status:
          typeof transaction?.transaction_status === "string"
            ? transaction.transaction_status
            : null,
      });
      return jsonResponse({ error: "MIDTRANS_RESPONSE_INVALID" }, 502);
    }
    const amount = validation.amount;
    if (
      (transaction.transaction_status === "settlement" ||
        transaction.transaction_status === "capture") &&
      !isSuccessfulMidtransTransaction(transaction)
    ) {
      return jsonResponse({ error: "PAYMENT_NOT_ACCEPTED" }, 502);
    }

    const applied = await callRpc(
      supabaseUrl,
      serviceRoleKey,
      "apply_midtrans_payment_status",
      {
        p_provider_order_id: transaction.order_id,
        p_provider_transaction_id: transaction.transaction_id,
        p_provider_status: transaction.transaction_status,
        p_amount_rupiah: amount,
        p_notification_summary: makeNotificationSummary(transaction),
        p_fingerprint: await getMidtransFingerprint(transaction),
      },
    );
    if (!isRecord(applied) || typeof applied.ok !== "boolean") {
      throw new Error("Database returned an invalid payment status result");
    }
    if (!applied.ok) {
      const code =
        typeof applied.code === "string" ? applied.code : "INTERNAL_ERROR";
      const status = code === "UNKNOWN_ORDER" ? 404 : 400;
      return jsonResponse({ error: code }, status);
    }

    return jsonResponse({ payment_status: applied.payment_status }, 200);
  } catch (error) {
    console.error("check-payment-status failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return jsonResponse({ error: "INTERNAL_ERROR" }, 500);
  }
});
