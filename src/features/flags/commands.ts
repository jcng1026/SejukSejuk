import "server-only";

import { revalidatePath } from "next/cache";

import type { FieldValues } from "@/features/orders/commands";
import { fieldErrors } from "@/features/orders/schema";
import { guardRecord, rpcFailure, validationFailure } from "@/lib/action-helpers";
import type { Result } from "@/lib/result";
import { createClient } from "@/lib/supabase/server";

import { raiseSchema, resolveSchema } from "./schema";

// Flag commands shared by the form Server Actions and the REST API.

function refresh(orderId?: string): void {
  revalidatePath("/flags");
  revalidatePath("/orders");
  // Resolving knows only the flag id, so refresh every order page.
  if (orderId) revalidatePath(`/orders/${orderId}`);
  else revalidatePath("/orders/[id]", "page");
}

export async function raiseFlag(
  orderId: string,
  values: FieldValues,
): Promise<Result<{ id: string; message: string }>> {
  const blocked = await guardRecord(orderId, "Order not found.");
  if (blocked) return blocked;
  const parsed = raiseSchema.safeParse(values);
  if (!parsed.success) return validationFailure(fieldErrors(parsed.error));
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("raise_flag", {
      p_order_id: orderId,
      p_severity: parsed.data.severity,
      p_message: parsed.data.message,
    })
    .single<{ id: string }>();
  if (error) return rpcFailure("raise_flag", error);
  refresh(orderId);
  return { ok: true, data: { id: data.id, message: "Flag raised." } };
}

export async function resolveFlag(
  flagId: string,
  values: FieldValues,
): Promise<Result<{ message: string }>> {
  const blocked = await guardRecord(flagId, "Flag not found.");
  if (blocked) return blocked;
  const parsed = resolveSchema.safeParse(values);
  if (!parsed.success) return validationFailure(fieldErrors(parsed.error));
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_flag", {
    p_flag_id: flagId,
    p_note: parsed.data.note,
  });
  if (error) return rpcFailure("resolve_flag", error);
  refresh();
  return { ok: true, data: { message: "Flag resolved." } };
}
