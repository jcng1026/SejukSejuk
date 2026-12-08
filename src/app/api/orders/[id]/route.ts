import { updateOrder } from "@/features/orders/commands";
import { getOrderDetail } from "@/features/orders/order-detail";
import { handleRead, handleWrite } from "@/lib/api";
import { fail } from "@/lib/result";
import { isUuid } from "@/lib/validation";

/** GET /api/orders/{id} — one order with its job record, payment, flags and timeline. */
export async function GET(_request: Request, ctx: RouteContext<"/api/orders/[id]">) {
  const { id } = await ctx.params;
  return handleRead(async () => {
    const order = isUuid(id) ? await getOrderDetail(id) : null;
    return order ? { ok: true, data: order } : fail("NOT_FOUND", "Order not found.");
  });
}

/** PATCH /api/orders/{id} — edit customer and job details (admin). */
export async function PATCH(request: Request, ctx: RouteContext<"/api/orders/[id]">) {
  const { id } = await ctx.params;
  return handleWrite(request, (fields) => updateOrder(id, fields, fields.expectedUpdatedAt));
}
