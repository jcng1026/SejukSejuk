import { assignOrder } from "@/features/orders/commands";
import { handleWrite } from "@/lib/api";

/** POST /api/orders/{id}/assign — assign or reassign the technician (admin). */
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[id]/assign">) {
  const { id } = await ctx.params;
  return handleWrite(request, (fields) => assignOrder(id, fields, fields.expectedUpdatedAt));
}
