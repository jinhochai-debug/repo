import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { markNotificationRead } from "@/lib/services/meetings";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await context.params;
  const row = markNotificationRead(id, user.id);
  if (row && row.href.startsWith("/") && !row.href.startsWith("//") && !row.href.includes("\\")) redirect(row.href);
  redirect("/inbox");
}
