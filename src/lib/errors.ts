import { IcaError } from "@immich-community-apps/sdk";

export function describeError(e: unknown): string {
  if (e instanceof IcaError) {
    if (e.status === 400 && /smart search/i.test(e.message))
      return "Smart search is switched off on this Immich server (Administration → Settings → Machine Learning), so the wizard can't read your photos' minds.";
    if (e.code === "permission_denied") return `Immich said no: ${e.message}`;
    if (e.code === "not_found") return "That album doesn't exist any more (or isn't yours).";
    return e.message;
  }
  return e instanceof Error ? e.message : String(e);
}
