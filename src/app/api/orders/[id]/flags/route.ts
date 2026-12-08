import { raiseFlag } from "@/features/flags/commands";
import { handleWrite } from "@/lib/api";

/** POST /api/orders/{id}/flags — raise a manual flag on an order. */
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[id]/flags">) {
  const { id } = await ctx.params;
  return handleWrite(request, (fields) => raiseFlag(id, fields), 201);
}
