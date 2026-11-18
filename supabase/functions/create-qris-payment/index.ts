import {
  getQrCodeUrl,
  parseMidtransTransaction,
  parseRupiahAmount,
  requestMidtrans,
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

function attemptResponse(value: unknown): Response | null {
  if (
    !isRecord(value) ||
    value.ok !== true ||
    typeof value.qr_code_url !== "string" ||
    typeof value.expires_at !== "string"
  ) {
    return null;
  }
  return response(
    {
      qr_code_url: value.qr_code_url,
      expires_at: value.expires_at,
    },
    200,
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
  const serverKey = Deno.env.get("MIDTRANS_SERVER_KEY");
  if (!supabaseUrl || !serviceRoleKey || !serverKey) {
    console.error(
      "create-qris-payment is missing required server configuration",
    );
    return errorResponse("INTERNAL_ERROR", 500);
  }

  try {
    const reservation = await callRpc(
      supabaseUrl,
      serviceRoleKey,
      "begin_qris_payment",
      { p_token: payload.token },
    );
    if (!isRecord(reservation) || typeof reservation.ok !== "boolean") {
      throw new Error("Database returned an invalid payment reservation");
    }

    if (!reservation.ok) {
      const code =
        typeof reservation.code === "string"
          ? reservation.code
          : "INTERNAL_ERROR";
      const statuses: Record<string, number> = {
        ORDER_NOT_FOUND: 404,
        NOT_QRIS_ORDER: 422,
        ORDER_NOT_PAYABLE: 409,
        ORDER_EXPIRED: 410,
        ATTEMPT_IN_PROGRESS: 409,
      };
      return errorResponse(code, statuses[code] ?? 500);
    }

    const reused = attemptResponse(reservation);
    if (reused) {
      return reused;
    }
    if (
      typeof reservation.attempt_id !== "string" ||
      typeof reservation.provider_order_id !== "string" ||
      typeof reservation.amount_rupiah !== "number" ||
      !Number.isSafeInteger(reservation.amount_rupiah) ||
      typeof reservation.expires_at !== "string"
    ) {
      throw new Error("Database returned an incomplete payment reservation");
    }

    const remainingSeconds = Math.floor(
      (Date.parse(reservation.expires_at) - Date.now()) / 1000,
    );
    if (remainingSeconds <= 0) {
      await callRpc(supabaseUrl, serviceRoleKey, "fail_qris_payment_attempt", {
        p_attempt_id: reservation.attempt_id,
        p_provider_status: "expire",
      });
      return errorResponse("ORDER_EXPIRED", 410);
    }

    const midtransResponse = await requestMidtrans(
      "/v2/charge",
      {
        method: "POST",
        body: JSON.stringify({
          payment_type: "gopay",
          transaction_details: {
            order_id: reservation.provider_order_id,
            gross_amount: reservation.amount_rupiah,
          },
          custom_expiry: {
            expiry_duration: remainingSeconds,
            unit: "second",
          },
        }),
      },
      serverKey,
    );

    if (!midtransResponse.ok) {
      if (midtransResponse.status >= 400 && midtransResponse.status < 500) {
        await callRpc(
          supabaseUrl,
          serviceRoleKey,
          "fail_qris_payment_attempt",
          {
            p_attempt_id: reservation.attempt_id,
            p_provider_status: `http_${midtransResponse.status}`,
          },
        );
      }
      console.error("Midtrans charge request failed", {
        status: midtransResponse.status,
      });
      return errorResponse("MIDTRANS_REQUEST_FAILED", 502);
    }

    const transaction = parseMidtransTransaction(await midtransResponse.json());
    const amount = transaction
      ? parseRupiahAmount(transaction.gross_amount)
      : null;
    const qrCodeUrl = transaction ? getQrCodeUrl(transaction) : null;
    if (
      !transaction ||
      transaction.order_id !== reservation.provider_order_id ||
      amount !== reservation.amount_rupiah ||
      transaction.currency !== "IDR" ||
      typeof transaction.transaction_id !== "string" ||
      transaction.transaction_status !== "pending" ||
      !qrCodeUrl
    ) {
      console.error("Midtrans charge response did not match the reservation");
      return errorResponse("MIDTRANS_RESPONSE_INVALID", 502);
    }

    const completed = await callRpc(
      supabaseUrl,
      serviceRoleKey,
      "complete_qris_payment_attempt",
      {
        p_attempt_id: reservation.attempt_id,
        p_provider_transaction_id: transaction.transaction_id,
        p_provider_status: transaction.transaction_status,
        p_qr_code_url: qrCodeUrl,
      },
    );
    if (isRecord(completed) && completed.code === "ATTEMPT_TERMINAL") {
      return errorResponse("PAYMENT_STATUS_CHANGED", 409);
    }
    const completedResponse = attemptResponse({
      ...(isRecord(completed) ? completed : {}),
      expires_at: reservation.expires_at,
    });
    if (!completedResponse) {
      throw new Error("Database did not save the QRIS payment response");
    }
    return completedResponse;
  } catch (error) {
    console.error("create-qris-payment failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return errorResponse("INTERNAL_ERROR", 500);
  }
});
