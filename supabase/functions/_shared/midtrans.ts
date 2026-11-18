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

export async function verifyMidtransSignature(
  transaction: MidtransTransaction,
  serverKey: string,
): Promise<boolean> {
  if (
    typeof transaction.order_id !== "string" ||
    typeof transaction.status_code !== "string" ||
    typeof transaction.gross_amount !== "string" ||
    typeof transaction.signature_key !== "string" ||
    !/^[0-9a-f]{128}$/i.test(transaction.signature_key)
  ) {
    return false;
  }

  const expected = await sha512Hex(
    `${transaction.order_id}${transaction.status_code}${transaction.gross_amount}${serverKey}`,
  );
  return constantTimeEqual(expected, transaction.signature_key);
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
