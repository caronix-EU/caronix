import { requireAdmin } from "@/lib/server/requireAdmin";
import { deleteOfferPhotos } from "@/lib/server/offerFiles";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Verwijdert in één keer alle foto's van dit aanbod (auto's en gegevens blijven staan). */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  try {
    const removed = await deleteOfferPhotos(id);
    return Response.json({ removed }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Verwijderen mislukt." }, { status: 500 });
  }
}
