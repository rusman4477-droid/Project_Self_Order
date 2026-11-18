import { validateCreateOrderPayload } from "./validation.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const errorMessages: Record<string, string> = {
  INVALID_REQUEST: "Data pesanan tidak valid.",
  INVALID_NAME: "Nama wajib diisi dan maksimal 40 karakter.",
  EMPTY_CART: "Keranjang masih kosong.",
  INVALID_QUANTITY: "Jumlah item harus antara 1 dan 100.",
  NOTE_TOO_LONG: "Catatan per item maksimal 140 karakter.",
  TABLE_UNAVAILABLE: "Meja tidak ditemukan atau sedang tidak aktif.",
  PRODUCT_UNAVAILABLE: "Ada produk yang habis atau tidak tersedia.",
  INVALID_OPTIONS: "Pilihan produk tidak sesuai atau melewati batas.",
  PAYMENT_METHOD_DISABLED: "Metode pembayaran ini sedang tidak tersedia.",
  IDEMPOTENCY_KEY_REUSED:
    "Kunci pengiriman sudah dipakai untuk data pesanan lain.",
  ACTIVE_ORDER_LIMIT: "Meja ini sudah memiliki 3 pesanan aktif.",
  INTERNAL_ERROR: "Pesanan belum dapat dibuat. Coba lagi sebentar.",
};

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function errorResponse(code: string, status?: number): Response {
  const resolvedStatus =
    status ??
    (code === "INVALID_REQUEST"
      ? 400
      : code === "IDEMPOTENCY_KEY_REUSED" || code === "ACTIVE_ORDER_LIMIT"
        ? 409
        : code === "INTERNAL_ERROR"
          ? 500
          : 422);
  return jsonResponse(
    {
      error: {
        code,
        message: errorMessages[code] ?? errorMessages.INTERNAL_ERROR,
      },
    },
    resolvedStatus,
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
    if (new TextEncoder().encode(rawBody).byteLength > 65_536) {
      return errorResponse("INVALID_REQUEST");
    }
    payload = JSON.parse(rawBody);
  } catch {
    return errorResponse("INVALID_REQUEST");
  }

  const validated = validateCreateOrderPayload(payload);
  if (!validated.ok) {
    return errorResponse(validated.code);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("create-order is missing required server configuration");
    return errorResponse("INTERNAL_ERROR");
  }

  const body = validated.value;
  const rpcPayload = {
    p_table_id: body.table_id ?? null,
    p_table_code: body.table_code ?? null,
    p_customer_name: body.customer_name,
    p_items: body.items,
    p_payment_method: body.payment_method,
    p_idempotency_key: body.idempotency_key,
  };

  try {
    const rpcResponse = await fetch(
      `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/create_order`,
      {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(rpcPayload),
      },
    );

    if (!rpcResponse.ok) {
      console.error("create-order database call failed", {
        status: rpcResponse.status,
      });
      return errorResponse("INTERNAL_ERROR");
    }

    const result: unknown = await rpcResponse.json();
    if (
      typeof result !== "object" ||
      result === null ||
      !("ok" in result) ||
      typeof result.ok !== "boolean"
    ) {
      console.error("create-order database returned an invalid response");
      return errorResponse("INTERNAL_ERROR");
    }
    if (!result.ok) {
      const code =
        "code" in result && typeof result.code === "string"
          ? result.code
          : "INTERNAL_ERROR";
      return errorResponse(code);
    }
    if (
      !("response" in result) ||
      typeof result.response !== "object" ||
      result.response === null
    ) {
      console.error("create-order database response omitted the order result");
      return errorResponse("INTERNAL_ERROR");
    }

    const responseStatus =
      "replayed" in result && result.replayed === true ? 200 : 201;
    return jsonResponse(result.response, responseStatus);
  } catch {
    console.error("create-order database request failed");
    return errorResponse("INTERNAL_ERROR");
  }
});
