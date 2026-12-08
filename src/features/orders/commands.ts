import "server-only";

import { revalidatePath } from "next/cache";

import { guardRecord, requireSignedIn, rpcFailure, validationFailure } from "@/lib/action-helpers";
import type { Result } from "@/lib/result";
import { createClient } from "@/lib/supabase/server";

import {
  assignSchema,
  editOrderSchema,
  fieldErrors,
  newOrderSchema,
  rescheduleSchema,
} from "./schema";

// One command per order write, shared by the form Server Actions and the REST API, so both
// validate the same fields with the same messages and call the same database function.

/** Field values as a form sends them: every value a string. */
export type FieldValues = Record<string, string>;

export interface CreatedOrder {
  id: string;
  orderNo: string;
  status: string;
}

export async function createOrder(values: FieldValues): Promise<Result<CreatedOrder>> {
  const signedOut = await requireSignedIn();
  if (signedOut) return signedOut;
  const parsed = newOrderSchema.safeParse(values);
  if (!parsed.success) return validationFailure(fieldErrors(parsed.error));

  const input = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("create_order", {
      p_customer_name: input.customerName,
      p_customer_phone: input.customerPhone,
      p_customer_address: input.customerAddress,
      p_problem_description: input.problemDescription,
      p_service_type_id: input.serviceTypeId,
      p_quoted_sen: input.quotedSen,
      p_scheduled_at: input.scheduledAt,
      p_technician_id: input.technicianId,
      p_admin_notes: input.adminNotes,
    })
    .single<{ id: string; order_no: string; status: string }>();
  if (error) return rpcFailure("create_order", error);

  revalidatePath("/orders");
  return { ok: true, data: { id: data.id, orderNo: data.order_no, status: data.status } };
}

/**
 * The order's updated_at as the editor loaded it. The database refuses the edit with CONFLICT
 * if the order changed since (FMEA #8); anything missing or malformed skips the check.
 */
function expectedVersion(value: unknown): string | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;
}

/** Runs a write RPC for one order. RLS and the RPC itself enforce role and state. */
async function runOrderRpc(
  rpc: "update_order" | "assign_order" | "reschedule_order",
  orderId: string,
  args: Record<string, unknown>,
  message: string,
): Promise<Result<{ message: string }>> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(rpc, { p_order_id: orderId, ...args });
  if (error) return rpcFailure(rpc, error);
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/orders");
  return { ok: true, data: { message } };
}

// The order id comes from the browser or the URL, so it is checked like any other input.
const guard = (orderId: unknown) => guardRecord(orderId, "Order not found.");

export async function updateOrder(
  orderId: string,
  values: FieldValues,
  loadedUpdatedAt?: unknown,
): Promise<Result<{ message: string }>> {
  const blocked = await guard(orderId);
  if (blocked) return blocked;
  const parsed = editOrderSchema.safeParse(values);
  if (!parsed.success) return validationFailure(fieldErrors(parsed.error));
  const input = parsed.data;
  return runOrderRpc(
    "update_order",
    orderId,
    {
      p_customer_name: input.customerName,
      p_customer_phone: input.customerPhone,
      p_customer_address: input.customerAddress,
      p_problem_description: input.problemDescription,
      p_service_type_id: input.serviceTypeId,
      p_quoted_sen: input.quotedSen,
      p_admin_notes: input.adminNotes,
      p_reason: input.reason,
      p_expected_updated_at: expectedVersion(loadedUpdatedAt),
    },
    "Order updated.",
  );
}

export async function assignOrder(
  orderId: string,
  values: FieldValues,
  loadedUpdatedAt?: unknown,
): Promise<Result<{ message: string }>> {
  const blocked = await guard(orderId);
  if (blocked) return blocked;
  const parsed = assignSchema.safeParse(values);
  if (!parsed.success) return validationFailure(fieldErrors(parsed.error));
  return runOrderRpc(
    "assign_order",
    orderId,
    {
      p_technician_id: parsed.data.technicianId,
      p_reason: parsed.data.reason,
      p_expected_updated_at: expectedVersion(loadedUpdatedAt),
    },
    "Technician assigned.",
  );
}

export async function rescheduleOrder(
  orderId: string,
  values: FieldValues,
  loadedUpdatedAt?: unknown,
): Promise<Result<{ message: string }>> {
  const blocked = await guard(orderId);
  if (blocked) return blocked;
  const parsed = rescheduleSchema.safeParse(values);
  if (!parsed.success) return validationFailure(fieldErrors(parsed.error));
  return runOrderRpc(
    "reschedule_order",
    orderId,
    {
      p_scheduled_at: parsed.data.scheduledAt,
      p_reason: parsed.data.reason,
      p_expected_updated_at: expectedVersion(loadedUpdatedAt),
    },
    "Order rescheduled.",
  );
}
