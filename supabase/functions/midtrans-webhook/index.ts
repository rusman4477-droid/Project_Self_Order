import {
  checkMidtransSignature,
  describeSignatureFailure,
  getMidtransFingerprint,
  getSigningKeys,
  isSuccessfulMidtransTransaction,
  makeNotificationSummary,
  parseMidtransTransaction,
  parseRupiahAmount,
} from "../_shared/midtrans.ts";

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") {
    return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  let transaction: ReturnType<typeof parseMidtransTransaction>;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 65_536) {
      return jsonResponse({ error: "INVALID_NOTIFICATION" }, 400);
    }
    transaction = parseMidtransTransaction(JSON.parse(rawBody));
  } catch {
    return jsonResponse({ error: "INVALID_NOTIFICATION" }, 400);
  }

  const signingKeys = getSigningKeys((name) => Deno.env.get(name));
  if (signingKeys.length === 0) {
    console.error("midtrans-webhook has no Midtrans signing key configured");
    return jsonResponse({ error: "INTERNAL_ERROR" }, 500);
  }
  const signatureCheck = transaction
    ? await checkMidtransSignature(transaction, signingKeys)
    : ({
        valid: false,
        reason: "MALFORMED_PAYLOAD",
        malformedFields: ["body"],
      } as const);
  if (!transaction || !signatureCheck.valid) {
    if (!signatureCheck.valid) {
      console.warn(
        "midtrans-webhook rejected a notification signature",
        describeSignatureFailure(transaction, signatureCheck, signingKeys),
      );
    }
    return jsonResponse({ error: "INVALID_SIGNATURE" }, 401);
  }

  // Tombol "Test notification URL" di dashboard Midtrans mengirim order ID buatan
  // yang tidak ada di database. Jika signature-nya sah, cukup balas 200 tanpa
  // menyentuh database. Signature yang salah sudah ditolak 401 di atas.
  if (
    typeof transaction.order_id === "string" &&
    transaction.order_id.startsWith("payment_notif_test_")
  ) {
    return jsonResponse({ ok: true, test: true }, 200);
  }

  const amount = parseRupiahAmount(transaction.gross_amount);
  if (
    typeof transaction.order_id !== "string" ||
    typeof transaction.status_code !== "string" ||
    typeof transaction.transaction_status !== "string" ||
    typeof transaction.transaction_id !== "string" ||
    (transaction.payment_type !== "qris" &&
      transaction.payment_type !== "gopay") ||
    transaction.currency !== "IDR" ||
    amount === null
  ) {
    return jsonResponse({ error: "INVALID_NOTIFICATION" }, 400);
  }
  if (
    (transaction.transaction_status === "settlement" ||
      transaction.transaction_status === "capture") &&
    !isSuccessfulMidtransTransaction(transaction)
  ) {
    return jsonResponse({ error: "PAYMENT_NOT_ACCEPTED" }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "midtrans-webhook is missing required database configuration",
    );
    return jsonResponse({ error: "INTERNAL_ERROR" }, 500);
  }

  try {
    const fingerprint = await getMidtransFingerprint(transaction);
    const rpcResponse = await fetch(
      `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/apply_midtrans_payment_status`,
      {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          p_provider_order_id: transaction.order_id,
          p_provider_transaction_id: transaction.transaction_id,
          p_provider_status: transaction.transaction_status,
          p_amount_rupiah: amount,
          p_notification_summary: makeNotificationSummary(transaction),
          p_fingerprint: fingerprint,
        }),
      },
    );

    if (!rpcResponse.ok) {
      console.error("midtrans-webhook database call failed", {
        status: rpcResponse.status,
      });
      return jsonResponse({ error: "DATABASE_ERROR" }, 503);
    }

    const result: unknown = await rpcResponse.json();
    if (!isRecord(result) || typeof result.ok !== "boolean") {
      console.error("midtrans-webhook database returned an invalid response");
      return jsonResponse({ error: "DATABASE_ERROR" }, 503);
    }
    if (!result.ok) {
      const code =
        typeof result.code === "string" ? result.code : "INVALID_NOTIFICATION";
      const status = code === "UNKNOWN_ORDER" ? 404 : 400;
      return jsonResponse({ error: code }, status);
    }

    return jsonResponse(
      { ok: true, duplicate: result.duplicate === true },
      200,
    );
  } catch (error) {
    console.error("midtrans-webhook failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return jsonResponse({ error: "INTERNAL_ERROR" }, 503);
  }
});
