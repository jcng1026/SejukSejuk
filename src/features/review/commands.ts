import "server-only";

import { revalidatePath } from "next/cache";

import type { FieldValues } from "@/features/orders/commands";
import { guardRecord, rpcFailure, validationFailure } from "@/lib/action-helpers";
import type { Result } from "@/lib/result";
import { createClient } from "@/lib/supabase/server";

import { closeSchema, sendBackSchema } from "./schema";

// Review commands shared by the form Server Actions and the REST API.

const guard = (orderId: unknown) => guardRecord(orderId, "Order not found.");

function refresh(orderId: string): void {
  revalidatePath("/review");
  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
}

export async function approveOrder(orderId: string): Promise<Result<{ message: string }>> {
  const blocked = await guard(orderId);
  if (blocked) return blocked;
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_order", {
    p_order_id: orderId,
    p_decision: "approve",
  });
  if (error) return rpcFailure("review_order", error);
  refresh(orderId);
  return { ok: true, data: { message: "Approved." } };
}

export async function sendBackOrder(
  orderId: string,
  values: FieldValues,
): Promise<Result<{ message: string }>> {
  const blocked = await guard(orderId);
  if (blocked) return blocked;
  const parsed = sendBackSchema.safeParse({ reason: values.reason ?? "" });
  if (!parsed.success) return validationFailure({ reason: "Say what needs redoing." });
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_order", {
    p_order_id: orderId,
    p_decision: "send_back",
    p_reason: parsed.data.reason,
  });
  if (error) return rpcFailure("review_order", error);
  refresh(orderId);
  return { ok: true, data: { message: "Sent back to the technician." } };
}

export async function closeOrder(
  orderId: string,
  values: FieldValues,
): Promise<Result<{ message: string }>> {
  const blocked = await guard(orderId);
  if (blocked) return blocked;
  const parsed = closeSchema.safeParse({ note: values.note ?? "" });
  if (!parsed.success) return validationFailure({ note: parsed.error.issues[0].message });
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_order", {
    p_order_id: orderId,
    p_note: parsed.data.note || null,
  });
  if (error) {
    const failure = rpcFailure("close_order", error);
    // The database asks for a note when payment is short; show it on the field.
    return failure.error.code === "VALIDATION"
      ? validationFailure({ note: failure.error.message })
      : failure;
  }
  refresh(orderId);
  return { ok: true, data: { message: "Order closed." } };
}
