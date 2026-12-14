import type { AppContext, Album, Asset, BulkIdResult } from "@immich-community-apps/sdk";

/**
 * Album operations the SDK doesn't wrap yet (see README → "SDK gaps").
 * All of these are Stable Immich endpoints, called through ctx.immich.request().
 */
export function updateAlbum(ctx: AppContext, id: string, patch: { albumName?: string; description?: string; albumThumbnailAssetId?: string }): Promise<Album> {
  return ctx.immich.request<Album>("PATCH", `/albums/${encodeURIComponent(id)}`, { body: patch });
}

export function removeAssets(ctx: AppContext, albumId: string, ids: string[]): Promise<BulkIdResult[]> {
  return ctx.immich.request<BulkIdResult[]>("DELETE", `/albums/${encodeURIComponent(albumId)}/assets`, { body: { ids } });
}

/** One page of an album's photos, via metadata search (works whether or not GET /albums/:id embeds assets). */
export async function albumAssetsPage(ctx: AppContext, albumId: string, page: number, size = 120): Promise<{ items: Asset[]; nextPage: string | null; total: number }> {
  const r = await ctx.immich.search.metadata({ albumIds: [albumId], page, size, order: "desc" });
  return { items: r.items, nextPage: r.nextPage, total: r.total };
}

/** Every asset id in an album (used to mark "already in this album" while adding). */
export async function allAlbumAssetIds(ctx: AppContext, albumId: string): Promise<Set<string>> {
  const ids = new Set<string>();
  for (let page = 1; page < 50; page++) {
    const r = await albumAssetsPage(ctx, albumId, page, 1000);
    r.items.forEach((a) => ids.add(a.id));
    if (!r.nextPage) break;
  }
  return ids;
}

/** Albums made with the wizard, remembered in app storage so the gallery can show a little badge. */
export interface WizardMeta { mode: "silly" | "nice"; queries: string[]; at: number }
export const metaKey = (albumId: string) => `album:${albumId}`;

export async function rememberAlbum(ctx: AppContext, albumId: string, meta: WizardMeta): Promise<void> {
  const prev = await ctx.storage.get<WizardMeta>(metaKey(albumId));
  const queries = [...new Set([...(prev?.queries ?? []), ...meta.queries])].slice(-20);
  await ctx.storage.set(metaKey(albumId), { mode: prev?.mode ?? meta.mode, queries, at: prev?.at ?? meta.at });
}

export async function wizardAlbums(ctx: AppContext): Promise<Map<string, WizardMeta>> {
  const keys = await ctx.storage.keys("album:");
  const out = new Map<string, WizardMeta>();
  await Promise.all(keys.map(async (k) => {
    const v = await ctx.storage.get<WizardMeta>(k);
    if (v) out.set(k.slice("album:".length), v);
  }));
  return out;
}
