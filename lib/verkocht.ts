// Hoe lang een verkochte auto nog bereikbaar blijft voordat de pagina een 404 geeft.
// Na deze termijn verdwijnt de pagina vanzelf: er is geen aparte opruimtaak nodig.
export const VERKOCHT_BEWAARTERMIJN_DAGEN = 60;

export function isVerkochtVerlopen(status?: string | null, verkochtOp?: string | null): boolean {
  if (status !== "verkocht" || !verkochtOp) return false;
  return Date.now() - new Date(verkochtOp).getTime() > VERKOCHT_BEWAARTERMIJN_DAGEN * 86_400_000;
}
