const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const tokenPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const errorMessages: Record<string, string> = {
  INVALID_REQUEST: "Masukan belum valid. Periksa isian, lalu coba lagi.",
  ORDER_NOT_FOUND: "Pesanan tidak ditemukan. Periksa tautan status pesanan.",
  ORDER_NOT_COMPLETE: "Masukan tersedia setelah pesanan selesai.",
  INVALID_RATING: "Pilih rating dari 1 sampai 5 bintang.",
  COMMENT_TOO_LONG: "Komentar privat maksimal 500 karakter.",
  FEEDBACK_ALREADY_SUBMITTED:
    "Masukan untuk pesanan ini sudah terkirim. Terima kasih.",
  INTERNAL_ERROR: "Masukan belum terkirim. Periksa koneksi, lalu coba lagi.",
};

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

function characterCount(value: string): number {
  return Array.from(value).length;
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
    Object.keys(payload).length !== 3 ||
    typeof payload.token !== "string" ||
    !tokenPattern.test(payload.token) ||
    typeof payload.rating !== "number" ||
    !Number.isSafeInteger(payload.rating) ||
    payload.rating < 1 ||
    payload.rating > 5 ||
    typeof payload.comment !== "string" ||
    characterCount(payload.comment) > 500
  ) {
    return errorResponse("INVALID_REQUEST", 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("submit-feedback is missing required server configuration");
    return errorResponse("INTERNAL_ERROR", 500);
  }

  try {
    const rpcResponse = await fetch(
      `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/submit_feedback`,
      {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          p_token: payload.token,
          p_rating: payload.rating,
          p_private_comment: payload.comment,
        }),
      },
    );

    if (!rpcResponse.ok) {
      console.error("submit-feedback database call failed", {
        status: rpcResponse.status,
      });
      return errorResponse("INTERNAL_ERROR", 500);
    }

    const result: unknown = await rpcResponse.json();
    if (!isRecord(result) || typeof result.ok !== "boolean") {
      console.error("submit-feedback database returned an invalid response");
      return errorResponse("INTERNAL_ERROR", 500);
    }
    if (!result.ok) {
      const code =
        typeof result.code === "string" ? result.code : "INTERNAL_ERROR";
      const status =
        code === "ORDER_NOT_FOUND"
          ? 404
          : code === "ORDER_NOT_COMPLETE" ||
              code === "FEEDBACK_ALREADY_SUBMITTED"
            ? 409
            : code === "INVALID_RATING" || code === "COMMENT_TOO_LONG"
              ? 400
              : 500;
      return errorResponse(code, status);
    }
    if (result.submitted !== true) {
      console.error("submit-feedback database returned an invalid outcome");
      return errorResponse("INTERNAL_ERROR", 500);
    }

    return response({ submitted: true }, 200);
  } catch (error) {
    console.error("submit-feedback database request failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return errorResponse("INTERNAL_ERROR", 500);
  }
});
