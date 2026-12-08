import { closeOrder } from "@/features/review/commands";
import { handleWrite } from "@/lib/api";

/** POST /api/orders/{id}/close — Reviewed → Closed; a note is required if payment is short. */
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[id]/close">) {
  const { id } = await ctx.params;
  return handleWrite(request, (fields) => closeOrder(id, fields));
}
