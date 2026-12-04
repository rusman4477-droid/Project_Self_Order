const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const tokenPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type PromptAction = "check" | "dismiss";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function response(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function errorResponse(
  code: string,
  message: string,
  status: number,
): Response {
  return response({ error: { code, message } }, status);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return errorResponse("INVALID_REQUEST", "Permintaan tidak valid.", 405);
  }

  let payload: unknown;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 1024) {
      return errorResponse("INVALID_REQUEST", "Permintaan tidak valid.", 400);
    }
    payload = JSON.parse(rawBody);
  } catch {
    return errorResponse("INVALID_REQUEST", "Permintaan tidak valid.", 400);
  }

  if (
    !isRecord(payload) ||
    Object.keys(payload).length !== 2 ||
    typeof payload.token !== "string" ||
    !tokenPattern.test(payload.token) ||
    (payload.action !== "check" && payload.action !== "dismiss")
  ) {
    return errorResponse("INVALID_REQUEST", "Permintaan tidak valid.", 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("feedback-prompt is missing required server configuration");
    return errorResponse(
      "INTERNAL_ERROR",
      "Prompt masukan belum dapat dimuat. Coba lagi.",
      500,
    );
  }

  const action = payload.action as PromptAction;
  const rpcName =
    action === "check"
      ? "get_feedback_prompt_by_token"
      : "dismiss_feedback_prompt_by_token";
  try {
    const rpcResponse = await fetch(
      `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/${rpcName}`,
      {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_token: payload.token }),
      },
    );

    if (!rpcResponse.ok) {
      console.error("feedback-prompt database call failed", {
        status: rpcResponse.status,
      });
      return errorResponse(
        "INTERNAL_ERROR",
        "Prompt masukan belum dapat dimuat. Coba lagi.",
        500,
      );
    }

    const result: unknown = await rpcResponse.json();
    if (!isRecord(result) || typeof result.ok !== "boolean") {
      console.error("feedback-prompt database returned an invalid response");
      return errorResponse(
        "INTERNAL_ERROR",
        "Prompt masukan belum dapat dimuat. Coba lagi.",
        500,
      );
    }
    if (!result.ok) {
      const code =
        typeof result.code === "string" ? result.code : "INTERNAL_ERROR";
      const message =
        code === "ORDER_NOT_FOUND"
          ? "Pesanan tidak ditemukan. Periksa tautan status pesanan."
          : code === "ORDER_NOT_COMPLETE"
            ? "Masukan tersedia setelah pesanan selesai."
            : "Prompt masukan belum dapat dimuat. Coba lagi.";
      return errorResponse(
        code,
        message,
        code === "ORDER_NOT_FOUND" ? 404 : code === "ORDER_NOT_COMPLETE" ? 409 : 500,
      );
    }

    if (action === "check") {
      if (
        typeof result.show_prompt !== "boolean" ||
        typeof result.feedback_submitted !== "boolean"
      ) {
        console.error("feedback-prompt database returned an invalid state");
        return errorResponse(
          "INTERNAL_ERROR",
          "Prompt masukan belum dapat dimuat. Coba lagi.",
          500,
        );
      }
      return response(
        {
          show_prompt: result.show_prompt,
          feedback_submitted: result.feedback_submitted,
        },
        200,
      );
    }

    if (
      result.dismissed !== true &&
      result.feedback_submitted !== true
    ) {
      console.error("feedback-prompt database returned an invalid outcome");
      return errorResponse(
        "INTERNAL_ERROR",
        "Pilihan menutup prompt belum tersimpan. Coba lagi.",
        500,
      );
    }
    return response(
      { dismissed: result.dismissed === true, feedback_submitted: result.feedback_submitted === true },
      200,
    );
  } catch (error) {
    console.error("feedback-prompt database request failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return errorResponse(
      "INTERNAL_ERROR",
      "Prompt masukan belum dapat dimuat. Periksa koneksi, lalu coba lagi.",
      500,
    );
  }
});
