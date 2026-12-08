"use server";

import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import { formValues } from "@/lib/action-helpers";
import type { FormState } from "@/lib/result";
import { isIsoDate } from "@/lib/validation";

import { assignOrder, createOrder, rescheduleOrder, updateOrder } from "./commands";
import { technicianDayLoad, type TechnicianJobSlot } from "./queries";

// Form wrappers: the rules live in ./commands, shared with the REST API.

/** Technicians' open jobs on a Malaysia date, for the assignment picker. */
export async function dayLoadAction(date: string): Promise<TechnicianJobSlot[]> {
  if (!(await getCurrentUser()) || !isIsoDate(date)) return [];
  return technicianDayLoad(date);
}

export async function createOrderAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const result = await createOrder(formValues(formData));
  if (!result.ok) return result;
  redirect(`/orders/${result.data.id}?created=1`);
}

export async function updateOrderAction(
  orderId: string,
  loadedUpdatedAt: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return updateOrder(orderId, formValues(formData), loadedUpdatedAt);
}

export async function assignOrderAction(
  orderId: string,
  loadedUpdatedAt: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return assignOrder(orderId, formValues(formData), loadedUpdatedAt);
}

export async function rescheduleOrderAction(
  orderId: string,
  loadedUpdatedAt: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return rescheduleOrder(orderId, formValues(formData), loadedUpdatedAt);
}
