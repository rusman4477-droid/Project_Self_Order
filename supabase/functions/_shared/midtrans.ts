export const MIDTRANS_SANDBOX_API = "https://api.sandbox.midtrans.com";
export const MIDTRANS_SANDBOX_LEGACY_API =
  "https://api.sandbox.veritrans.co.id";

export type MidtransTransaction = {
  order_id?: unknown;
  transaction_id?: unknown;
  transaction_status?: unknown;
  status_code?: unknown;
  gross_amount?: unknown;
  currency?: unknown;
  payment_type?: unknown;
  signature_key?: unknown;
  fraud_status?: unknown;
  transaction_time?: unknown;
  settlement_time?: unknown;
  actions?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseRupiahAmount(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") {
    return null;
  }
  const text = String(value);
  if (!/^(0|[1-9]\d*)(?:\.00)?$/.test(text)) {
    return null;
  }
  const amount = Number(text.replace(/\.00$/, ""));
  return Number.isSafeInteger(amount) ? amount : null;
}

export function parseMidtransTransaction(
  value: unknown,
): MidtransTransaction | null {
  return isRecord(value) ? value : null;
}

export async function sha512Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-512",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftBytes = new TextEncoder().encode(left.toLowerCase());
  const rightBytes = new TextEncoder().encode(right.toLowerCase());
  let difference = leftBytes.length ^ rightBytes.length;
  const length = Math.max(leftBytes.length, rightBytes.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }
  return difference === 0;
}

export type SigningKey = {
  source: "signature_secret" | "signature_secret_previous" | "server_key";
  value: string;
};

export type SignatureCheck =
  | { valid: true; source: SigningKey["source"] }
  | {
      valid: false;
      reason: "MALFORMED_PAYLOAD" | "BAD_SIGNATURE_FORMAT" | "NO_KEY_MATCH";
      malformedFields: string[];
    };

/**
 * Sejak 28 Oktober 2026 Midtrans menandatangani notifikasi dengan Signature
 * Secret Key yang terpisah dari Server Key. Server Key hanya dipakai sebagai
 * cadangan jika Signature Secret Key belum diatur (akun lama: nilainya sama).
 */
export function getSigningKeys(
  read: (name: string) => string | undefined,
): SigningKey[] {
  const keys: SigningKey[] = [];
  const add = (source: SigningKey["source"], name: string) => {
    const value = read(name)?.trim();
    if (value) {
      keys.push({ source, value });
    }
  };
  add("signature_secret", "MIDTRANS_SIGNATURE_SECRET_KEY");
  add("signature_secret_previous", "MIDTRANS_SIGNATURE_SECRET_KEY_PREVIOUS");
  if (!keys.some((key) => key.source === "signature_secret")) {
    add("server_key", "MIDTRANS_SERVER_KEY");
  }
  return keys;
}

export async function checkMidtransSignature(
  transaction: MidtransTransaction,
  keys: SigningKey[],
): Promise<SignatureCheck> {
  const malformedFields = (
    ["order_id", "status_code", "gross_amount", "signature_key"] as const
  ).filter((field) => typeof transaction[field] !== "string");
  if (malformedFields.length > 0) {
    return { valid: false, reason: "MALFORMED_PAYLOAD", malformedFields };
  }
  const { order_id, status_code, gross_amount, signature_key } =
    transaction as Record<string, string>;
  if (!/^[0-9a-f]{128}$/i.test(signature_key)) {
    return { valid: false, reason: "BAD_SIGNATURE_FORMAT", malformedFields: [] };
  }

  let matched: SigningKey["source"] | null = null;
  for (const key of keys) {
    const expected = await sha512Hex(
      `${order_id}${status_code}${gross_amount}${key.value}`,
    );
    if (constantTimeEqual(expected, signature_key) && matched === null) {
      matched = key.source;
    }
  }
  return matched
    ? { valid: true, source: matched }
    : { valid: false, reason: "NO_KEY_MATCH", malformedFields: [] };
}

export async function verifyMidtransSignature(
  transaction: MidtransTransaction,
  serverKey: string,
): Promise<boolean> {
  const result = await checkMidtransSignature(transaction, [
    { source: "server_key", value: serverKey },
  ]);
  return result.valid;
}

/** Ringkasan aman untuk log: tanpa key, tanpa signature, tanpa nilai nominal. */
export function describeSignatureFailure(
  transaction: MidtransTransaction | null,
  check: Extract<SignatureCheck, { valid: false }>,
  keys: SigningKey[],
): Record<string, unknown> {
  const text = (value: unknown) =>
    typeof value === "string" && value.length <= 40 ? value : null;
  return {
    reason: check.reason,
    malformed_fields: check.malformedFields,
    key_sources_tried: keys.map((key) => key.source),
    status_code: text(transaction?.status_code),
    transaction_status: text(transaction?.transaction_status),
    payment_type: text(transaction?.payment_type),
    gross_amount_type: typeof transaction?.gross_amount,
    is_dashboard_test:
      typeof transaction?.order_id === "string" &&
      transaction.order_id.startsWith("payment_notif_test"),
  };
}

export function getMidtransAuthorization(serverKey: string): string {
  return `Basic ${btoa(`${serverKey}:`)}`;
}

export async function requestMidtrans(
  path: string,
  init: RequestInit,
  serverKey: string,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  return fetcher(`${MIDTRANS_SANDBOX_API}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: getMidtransAuthorization(serverKey),
      ...init.headers,
    },
  });
}

export function getQrCodeUrl(transaction: MidtransTransaction): string | null {
  if (!Array.isArray(transaction.actions)) {
    return null;
  }

  const action = transaction.actions.find(
    (candidate) =>
      isRecord(candidate) &&
      candidate.name === "generate-qr-code" &&
      candidate.method === "GET" &&
      typeof candidate.url === "string",
  );
  if (!isRecord(action) || typeof action.url !== "string") {
    return null;
  }

  try {
    const url = new URL(action.url);
    const allowedHosts = new Set([
      "api.sandbox.midtrans.com",
      "api.sandbox.veritrans.co.id",
    ]);
    return url.protocol === "https:" &&
      allowedHosts.has(url.hostname) &&
      url.pathname.endsWith("/qr-code")
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

export function makeNotificationSummary(
  transaction: MidtransTransaction,
): Record<string, string | null> {
  const fields = [
    "order_id",
    "transaction_id",
    "transaction_status",
    "status_code",
    "gross_amount",
    "currency",
    "payment_type",
    "fraud_status",
    "transaction_time",
    "settlement_time",
  ] as const;
  return Object.fromEntries(
    fields.map((field) => [
      field,
      typeof transaction[field] === "string" ? transaction[field] : null,
    ]),
  );
}

export async function getMidtransFingerprint(
  transaction: MidtransTransaction,
): Promise<string> {
  return sha256Hex(
    JSON.stringify([
      transaction.order_id ?? null,
      transaction.status_code ?? null,
      transaction.gross_amount ?? null,
      transaction.transaction_status ?? null,
      transaction.transaction_id ?? null,
      transaction.transaction_time ?? null,
      transaction.settlement_time ?? null,
    ]),
  );
}

export function isSuccessfulMidtransTransaction(
  transaction: MidtransTransaction,
): boolean {
  return (
    transaction.status_code === "200" &&
    (transaction.transaction_status === "settlement" ||
      transaction.transaction_status === "capture") &&
    (transaction.fraud_status === undefined ||
      transaction.fraud_status === "accept")
  );
}

export type StatusValidation =
  | { ok: true; amount: number }
  | { ok: false; failedFields: string[] };

function isStatusCodeConsistent(status: string, code: unknown): boolean {
  if (typeof code !== "string" || !/^\d{3}$/.test(code)) {
    return false;
  }
  switch (status) {
    case "pending":
      return code === "201";
    case "settlement":
      return code === "200";
    case "capture":
      return code === "200" || code === "201";
    case "deny":
    case "cancel":
    case "expire":
    case "failure":
      // Hanya menolak badan galat ("tidak ditemukan" 404 dan 5xx).
      return code !== "404" && !code.startsWith("5");
    default:
      return code.startsWith("2");
  }
}

/**
 * Memvalidasi respons GET /v2/{order_id}/status terhadap percobaan bayar di
 * database. Mengembalikan NAMA field yang gagal (bukan nilainya) untuk log.
 */
export function validateMidtransStatusResponse(
  transaction: MidtransTransaction | null,
  expected: { orderId: string; amountRupiah: number },
): StatusValidation {
  if (!transaction) {
    return { ok: false, failedFields: ["body"] };
  }
  const failedFields: string[] = [];
  const amount = parseRupiahAmount(transaction.gross_amount);

  if (transaction.order_id !== expected.orderId) failedFields.push("order_id");
  if (amount === null) failedFields.push("gross_amount_format");
  else if (amount !== expected.amountRupiah) failedFields.push("gross_amount");
  if (transaction.currency !== "IDR") failedFields.push("currency");
  if (
    transaction.payment_type !== "qris" &&
    transaction.payment_type !== "gopay"
  ) {
    failedFields.push("payment_type");
  }
  if (typeof transaction.transaction_id !== "string") {
    failedFields.push("transaction_id");
  }
  if (typeof transaction.transaction_status !== "string") {
    failedFields.push("transaction_status");
  } else if (
    !isStatusCodeConsistent(transaction.transaction_status, transaction.status_code)
  ) {
    failedFields.push("status_code");
  }

  return failedFields.length === 0 && amount !== null
    ? { ok: true, amount }
    : { ok: false, failedFields };
}
