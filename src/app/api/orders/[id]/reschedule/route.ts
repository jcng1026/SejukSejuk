import { rescheduleOrder } from "@/features/orders/commands";
import { handleWrite } from "@/lib/api";

/** POST /api/orders/{id}/reschedule — move the visit (admin). */
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[id]/reschedule">) {
  const { id } = await ctx.params;
  return handleWrite(request, (fields) => rescheduleOrder(id, fields, fields.expectedUpdatedAt));
}
