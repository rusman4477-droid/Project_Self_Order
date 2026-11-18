import assert from "node:assert/strict";
import test from "node:test";
import { validateCreateOrderPayload } from "./validation.ts";

const validPayload = {
  table_id: "00000000-0000-4000-8000-000000000001",
  customer_name: "Rani",
  items: [
    {
      product_id: "00000000-0000-4000-8000-000000000002",
      quantity: 2,
      option_ids: ["00000000-0000-4000-8000-000000000003"],
      note: "Es sedikit",
    },
  ],
  payment_method: "qris",
  idempotency_key: "00000000-0000-4000-8000-000000000004",
};

test("normalizes the accepted input without price fields", () => {
  const result = validateCreateOrderPayload(validPayload);

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.customer_name, "Rani");
    assert.equal(result.value.items[0].quantity, 2);
    assert.equal("total_rupiah" in result.value, false);
  }
});

test("rejects a payload that includes browser-supplied prices", () => {
  const result = validateCreateOrderPayload({
    ...validPayload,
    total_rupiah: 1,
  });

  assert.deepEqual(result, { ok: false, code: "INVALID_REQUEST" });
});

test("requires exactly one valid table selector", () => {
  assert.deepEqual(
    validateCreateOrderPayload({ ...validPayload, table_code: "23456789" }),
    { ok: false, code: "INVALID_REQUEST" },
  );
  assert.deepEqual(
    validateCreateOrderPayload({ ...validPayload, table_id: undefined }),
    { ok: false, code: "INVALID_REQUEST" },
  );
});

test("rejects an invalid quantity, duplicate choices, and an overlong note", () => {
  assert.deepEqual(
    validateCreateOrderPayload({
      ...validPayload,
      items: [{ ...validPayload.items[0], quantity: 101 }],
    }),
    { ok: false, code: "INVALID_QUANTITY" },
  );
  assert.deepEqual(
    validateCreateOrderPayload({
      ...validPayload,
      items: [
        {
          ...validPayload.items[0],
          option_ids: [
            "00000000-0000-4000-8000-000000000003",
            "00000000-0000-4000-8000-000000000003",
          ],
        },
      ],
    }),
    { ok: false, code: "INVALID_OPTIONS" },
  );
  assert.deepEqual(
    validateCreateOrderPayload({
      ...validPayload,
      items: [{ ...validPayload.items[0], note: "a".repeat(141) }],
    }),
    { ok: false, code: "NOTE_TOO_LONG" },
  );
});
