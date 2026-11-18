import { getMidtransMode } from "../_shared/midtrans-mode.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const tokenPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const paymentStatuses = new Set([
  "menunggu_pembayaran",
  "lunas",
  "gagal",
  "kedaluwarsa",
  "dibatalkan",
  "perlu_dikembalikan",
]);
const kitchenStatuses = new Set([
  "baru",
  "sedang_disiapkan",
  "siap",
  "selesai",
  "dibatalkan",
]);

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

function isPaymentStatus(value: unknown): value is string {
  return typeof value === "string" && paymentStatuses.has(value);
}

function isQrCodeUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      ["api.sandbox.midtrans.com", "api.sandbox.veritrans.co.id"].includes(
        url.hostname,
      ) &&
      url.pathname.endsWith("/qr-code")
    );
  } catch {
    return false;
  }
}

function normalizeItems(value: unknown): Record<string, unknown>[] | null {
  if (!Array.isArray(value)) return null;
  const items: Record<string, unknown>[] = [];
  for (const candidate of value) {
    if (
      !isRecord(candidate) ||
      (candidate.product_id !== null &&
        typeof candidate.product_id !== "string") ||
      typeof candidate.name !== "string" ||
      !Number.isSafeInteger(candidate.unit_price_rupiah) ||
      !Number.isSafeInteger(candidate.options_total_rupiah) ||
      !Number.isSafeInteger(candidate.unit_total_rupiah) ||
      !Number.isSafeInteger(candidate.quantity) ||
      !Array.isArray(candidate.options) ||
      (candidate.note !== null && typeof candidate.note !== "string") ||
      !Number.isSafeInteger(candidate.subtotal_rupiah)
    ) {
      return null;
    }

    const options = candidate.options;
    if (
      !options.every(
        (option) =>
          isRecord(option) &&
          typeof option.group === "string" &&
          typeof option.choice === "string" &&
          Number.isSafeInteger(option.price_delta_rupiah),
      )
    ) {
      return null;
    }

    items.push({
      product_id: candidate.product_id,
      name: candidate.name,
      unit_price_rupiah: candidate.unit_price_rupiah,
      options_total_rupiah: candidate.options_total_rupiah,
      unit_total_rupiah: candidate.unit_total_rupiah,
      quantity: candidate.quantity,
      options,
      note: candidate.note,
      subtotal_rupiah: candidate.subtotal_rupiah,
    });
  }
  return items;
}

function normalizeReceipt(
  value: unknown,
): Record<string, unknown> | null {
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const items = normalizeItems(value.items);
  if (
    !items ||
    typeof value.cafe_name !== "string" ||
    (value.logo_url !== null && typeof value.logo_url !== "string") ||
    (value.address !== null && typeof value.address !== "string") ||
    (value.contact !== null && typeof value.contact !== "string") ||
    typeof value.customer_name !== "string" ||
    typeof value.table_label !== "string" ||
    typeof value.created_at !== "string" ||
    typeof value.paid_at !== "string" ||
    !Number.isSafeInteger(value.subtotal_rupiah) ||
    !Number.isSafeInteger(value.tax_rupiah) ||
    !Number.isSafeInteger(value.service_fee_rupiah) ||
    !Number.isSafeInteger(value.total_rupiah) ||
    (value.payment_method !== "qris" && value.payment_method !== "kasir") ||
    (value.payment_reference !== null &&
      typeof value.payment_reference !== "string")
  ) {
    return null;
  }
  return {
    cafe_name: value.cafe_name,
    logo_url: value.logo_url,
    address: value.address,
    contact: value.contact,
    customer_name: value.customer_name,
    table_label: value.table_label,
    created_at: value.created_at,
    paid_at: value.paid_at,
    subtotal_rupiah: value.subtotal_rupiah,
    tax_rupiah: value.tax_rupiah,
    service_fee_rupiah: value.service_fee_rupiah,
    total_rupiah: value.total_rupiah,
    payment_method: value.payment_method,
    payment_reference: value.payment_reference,
    items,
  };
}

function normalizeOrder(value: unknown): Record<string, unknown> | null {
  if (!isRecord(value)) return null;
  const items = normalizeItems(value.items);
  if (
    !items ||
    typeof value.order_number !== "string" ||
    !isPaymentStatus(value.payment_status) ||
    (value.kitchen_status !== null &&
      (typeof value.kitchen_status !== "string" ||
        !kitchenStatuses.has(value.kitchen_status))) ||
    (value.payment_method !== "qris" && value.payment_method !== "kasir") ||
    (value.fulfillment_mode !== "antar" &&
      value.fulfillment_mode !== "counter") ||
    typeof value.expires_at !== "string" ||
    (value.cancel_reason !== null &&
      typeof value.cancel_reason !== "string") ||
    (value.cancel_note !== null && typeof value.cancel_note !== "string") ||
    !Number.isSafeInteger(value.total_rupiah) ||
    !Number.isSafeInteger(value.subtotal_rupiah) ||
    !Number.isSafeInteger(value.tax_rupiah) ||
    !Number.isSafeInteger(value.service_fee_rupiah) ||
    typeof value.created_at !== "string" ||
    (value.paid_at !== null && typeof value.paid_at !== "string") ||
    typeof value.customer_name !== "string" ||
    typeof value.table_id !== "string" ||
    typeof value.table_label !== "string" ||
    typeof value.cash_enabled !== "boolean" ||
    (value.latest_attempt_status !== null &&
      !isPaymentStatus(value.latest_attempt_status))
  ) {
    return null;
  }

  const qrCodeUrl =
    value.payment_method === "qris" &&
    value.payment_status === "menunggu_pembayaran" &&
    value.latest_attempt_status === "menunggu_pembayaran" &&
    isQrCodeUrl(value.qr_code_url)
      ? value.qr_code_url
      : null;
  const receipt =
    value.paid_at === null ? null : normalizeReceipt(value.receipt);
  if (value.receipt !== null && !receipt) return null;

  return {
    order_number: value.order_number,
    payment_status: value.payment_status,
    kitchen_status: value.kitchen_status,
    payment_method: value.payment_method,
    fulfillment_mode: value.fulfillment_mode,
    expires_at: value.expires_at,
    cancel_reason: value.cancel_reason,
    cancel_note: value.cancel_note,
    total_rupiah: value.total_rupiah,
    subtotal_rupiah: value.subtotal_rupiah,
    tax_rupiah: value.tax_rupiah,
    service_fee_rupiah: value.service_fee_rupiah,
    created_at: value.created_at,
    paid_at: value.paid_at,
    customer_name: value.customer_name,
    table_id: value.table_id,
    table_label: value.table_label,
    cash_enabled: value.cash_enabled,
    latest_attempt_status: value.latest_attempt_status,
    qr_code_url: qrCodeUrl,
    items,
    receipt,
  };
}

async function callRpc(
  supabaseUrl: string,
  serviceRoleKey: string,
  token: string,
): Promise<unknown> {
  const result = await fetch(
    `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/get_order_by_token`,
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
  const midtransMode = getMidtransMode(Deno.env.get("MIDTRANS_SERVER_KEY"));
  if (!supabaseUrl || !serviceRoleKey || !midtransMode) {
    console.error("get-order is missing required server configuration");
    return errorResponse("INTERNAL_ERROR", 500);
  }

  try {
    const result = await callRpc(supabaseUrl, serviceRoleKey, payload.token);
    if (!isRecord(result) || typeof result.ok !== "boolean") {
      throw new Error("Database returned an invalid order response");
    }
    if (!result.ok) {
      const code =
        typeof result.code === "string" ? result.code : "INTERNAL_ERROR";
      return errorResponse(
        code,
        code === "ORDER_NOT_FOUND" ? 404 : 500,
      );
    }

    const order = normalizeOrder(result.order);
    if (!order) throw new Error("Database returned an incomplete order");
    return response({ order, sandbox_mode: midtransMode === "sandbox" }, 200);
  } catch (error) {
    console.error("get-order failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return errorResponse("INTERNAL_ERROR", 500);
  }
});
