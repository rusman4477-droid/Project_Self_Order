export type CreateOrderItem = {
  product_id: string;
  quantity: number;
  option_ids: string[];
  note: string | null;
};

export type CreateOrderInput = {
  table_id?: string;
  table_code?: string;
  customer_name: string;
  items: CreateOrderItem[];
  payment_method: "qris" | "kasir";
  idempotency_key: string;
};

export type ValidationResult =
  | { ok: true; value: CreateOrderInput }
  | {
      ok: false;
      code:
        | "INVALID_REQUEST"
        | "INVALID_NAME"
        | "EMPTY_CART"
        | "INVALID_QUANTITY"
        | "NOTE_TOO_LONG"
        | "INVALID_OPTIONS";
    };

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const tableCodePattern = /^[23456789abcdefghijkmnpqrstuvwxyz]{8}$/;
const inputFields = new Set([
  "table_id",
  "table_code",
  "customer_name",
  "items",
  "payment_method",
  "idempotency_key",
]);
const itemFields = new Set(["product_id", "quantity", "option_ids", "note"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyFields(
  value: Record<string, unknown>,
  fields: Set<string>,
): boolean {
  return Object.keys(value).every((field) => fields.has(field));
}

export function validateCreateOrderPayload(payload: unknown): ValidationResult {
  if (!isRecord(payload) || !hasOnlyFields(payload, inputFields)) {
    return { ok: false, code: "INVALID_REQUEST" };
  }

  const hasTableId = payload.table_id !== undefined;
  const hasTableCode = payload.table_code !== undefined;
  if (hasTableId === hasTableCode) {
    return { ok: false, code: "INVALID_REQUEST" };
  }

  const tableId =
    hasTableId &&
    typeof payload.table_id === "string" &&
    uuidPattern.test(payload.table_id)
      ? payload.table_id.toLowerCase()
      : undefined;
  const tableCode =
    hasTableCode &&
    typeof payload.table_code === "string" &&
    tableCodePattern.test(payload.table_code.trim().toLowerCase())
      ? payload.table_code.trim().toLowerCase()
      : undefined;
  if ((hasTableId && !tableId) || (hasTableCode && !tableCode)) {
    return { ok: false, code: "INVALID_REQUEST" };
  }

  if (typeof payload.customer_name !== "string") {
    return { ok: false, code: "INVALID_NAME" };
  }
  const customerName = payload.customer_name.trim();
  if (customerName.length === 0 || Array.from(customerName).length > 40) {
    return { ok: false, code: "INVALID_NAME" };
  }

  if (payload.payment_method !== "qris" && payload.payment_method !== "kasir") {
    return { ok: false, code: "INVALID_REQUEST" };
  }
  if (
    typeof payload.idempotency_key !== "string" ||
    !uuidV4Pattern.test(payload.idempotency_key)
  ) {
    return { ok: false, code: "INVALID_REQUEST" };
  }
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return { ok: false, code: "EMPTY_CART" };
  }

  const items: CreateOrderItem[] = [];
  for (const rawItem of payload.items) {
    if (!isRecord(rawItem) || !hasOnlyFields(rawItem, itemFields)) {
      return { ok: false, code: "INVALID_REQUEST" };
    }

    if (
      typeof rawItem.product_id !== "string" ||
      !uuidPattern.test(rawItem.product_id)
    ) {
      return { ok: false, code: "INVALID_REQUEST" };
    }
    if (
      typeof rawItem.quantity !== "number" ||
      !Number.isInteger(rawItem.quantity) ||
      rawItem.quantity < 1 ||
      rawItem.quantity > 100
    ) {
      return { ok: false, code: "INVALID_QUANTITY" };
    }
    if (
      rawItem.option_ids !== undefined &&
      !Array.isArray(rawItem.option_ids)
    ) {
      return { ok: false, code: "INVALID_OPTIONS" };
    }
    const optionIds = (rawItem.option_ids ?? []) as unknown[];
    if (
      !optionIds.every((id) => typeof id === "string" && uuidPattern.test(id))
    ) {
      return { ok: false, code: "INVALID_OPTIONS" };
    }
    const normalizedOptionIds = (optionIds as string[])
      .map((id) => id.toLowerCase())
      .sort();
    if (new Set(normalizedOptionIds).size !== normalizedOptionIds.length) {
      return { ok: false, code: "INVALID_OPTIONS" };
    }

    if (
      rawItem.note !== undefined &&
      rawItem.note !== null &&
      typeof rawItem.note !== "string"
    ) {
      return { ok: false, code: "INVALID_REQUEST" };
    }
    const note =
      typeof rawItem.note === "string" ? rawItem.note.trim() || null : null;
    if (note !== null && Array.from(note).length > 140) {
      return { ok: false, code: "NOTE_TOO_LONG" };
    }

    items.push({
      product_id: rawItem.product_id.toLowerCase(),
      quantity: rawItem.quantity,
      option_ids: normalizedOptionIds,
      note,
    });
  }

  return {
    ok: true,
    value: {
      ...(tableId ? { table_id: tableId } : { table_code: tableCode }),
      customer_name: customerName,
      items,
      payment_method: payload.payment_method,
      idempotency_key: payload.idempotency_key.toLowerCase(),
    },
  };
}
