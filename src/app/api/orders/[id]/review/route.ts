import { approveOrder, sendBackOrder } from "@/features/review/commands";
import { validationFailure } from "@/lib/action-helpers";
import { handleWrite } from "@/lib/api";

/** POST /api/orders/{id}/review — approve (→ Reviewed) or send back (→ In Progress) (manager). */
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[id]/review">) {
  const { id } = await ctx.params;
  return handleWrite(request, async (fields) => {
    if (fields.decision === "approve") return approveOrder(id);
    if (fields.decision === "send_back") return sendBackOrder(id, fields);
    return validationFailure({ decision: 'Choose "approve" or "send_back".' });
  });
}
