/**
 * Dev-only: ICA's mock Immich plus the album-editing endpoints Album Wizard needs, which the upstream mock
 * doesn't implement yet (see README → "Platform notes"). Mirrors real Immich behaviour and permission checks.
 *
 *   PORT=2283 node dev/mock-immich-plus.ts      # admin@example.com / admin
 *
 * Adds: GET /albums, GET/PATCH /albums/:id (cover + updatedAt), DELETE /albums/:id/assets,
 * POST /search/metadata with albumIds + pagination, and CLIP-like smart search (always returns a ranked list).
 */
import http from "node:http";
import { ASSETS, createMockImmich } from "../../immich-community-apps/dev/mock-immich/server.ts";

const mock = createMockImmich();
const upstream = mock.server.listeners("request")[0] as http.RequestListener;
const covers = new Map<string, string>();
const updated = new Map<string, string>();

// Seed a couple of ordinary albums so the gallery isn't empty on first run.
const admin = mock.users[0]!;
mock.albums.push(
  { id: crypto.randomUUID(), albumName: "Summer in Copenhagen", description: "", ownerId: admin.id, assetIds: [ASSETS[8]!.id, ASSETS[18]!.id, ASSETS[9]!.id, ASSETS[24]!.id], createdAt: "2025-07-02T10:00:00.000Z" },
  { id: crypto.randomUUID(), albumName: "Christmas", description: "Family, tree and far too much food", ownerId: admin.id, assetIds: [ASSETS[19]!.id, ASSETS[6]!.id, ASSETS[7]!.id], createdAt: "2025-12-27T10:00:00.000Z" },
);

const strip = (a: (typeof ASSETS)[number]) => {
  const { _desc, ...rest } = a;
  return { ...rest, exifInfo: { ...a.exifInfo, description: _desc } };
};
const albumDto = (a: (typeof mock.albums)[number]) => ({
  id: a.id, albumName: a.albumName, description: a.description, assetCount: a.assetIds.length,
  albumThumbnailAssetId: covers.get(a.id) && a.assetIds.includes(covers.get(a.id)!) ? covers.get(a.id)! : (a.assetIds[0] ?? null),
  createdAt: a.createdAt, updatedAt: updated.get(a.id) ?? a.createdAt, albumUsers: [],
});
const page = <T>(items: T[], p: number, size: number) => ({
  items: items.slice((p - 1) * size, p * size), count: Math.min(size, Math.max(0, items.length - (p - 1) * size)),
  total: items.length, facets: [], nextPage: p * size < items.length ? String(p + 1) : null,
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://mock");
  const path = url.pathname.replace(/^\/api/, "");
  const method = req.method ?? "GET";
  const ours =
    (method === "GET" && /^\/albums(\/[^/]+)?$/.test(path)) ||
    (method === "PATCH" && /^\/albums\/[^/]+$/.test(path)) ||
    (method === "DELETE" && /^\/albums\/[^/]+\/assets$/.test(path)) ||
    (method === "POST" && /^\/search\/(metadata|smart)$/.test(path));
  if (!ours) return upstream(req, res);

  const send = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  const fail = (status: number, message: string) => send(status, { message, statusCode: status });
  let raw = "";
  for await (const c of req) raw += c;
  const body = raw ? JSON.parse(raw) : {};

  // Auth, as in the upstream mock.
  const apiKey = req.headers["x-api-key"] as string | undefined;
  const bearer = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  let userId: string | undefined;
  let perms: string[] | "all" = "all";
  if (apiKey) {
    const k = mock.keys.find((k) => k.secret === apiKey);
    if (!k) return fail(401, "Invalid API key");
    userId = k.userId;
    perms = k.permissions.includes("all") ? "all" : k.permissions;
  } else if (bearer) userId = mock.sessions.get(bearer);
  if (!userId) return fail(401, "Authentication required");
  const need = (p: string) => (perms === "all" || perms.includes(p) ? true : (fail(403, `Missing required permission: ${p}`), false));
  const own = (id: string) => mock.albums.find((a) => a.id === id && a.ownerId === userId);

  let m: RegExpExecArray | null;
  if (method === "GET" && path === "/albums") return need("album.read") && send(200, mock.albums.filter((a) => a.ownerId === userId).map(albumDto));
  if (method === "GET" && (m = /^\/albums\/([^/]+)$/.exec(path))) {
    if (!need("album.read")) return;
    const a = own(m[1]!);
    return a ? send(200, albumDto(a)) : fail(400, "Not found or no album.read access");
  }
  if (method === "PATCH" && (m = /^\/albums\/([^/]+)$/.exec(path))) {
    if (!need("album.update")) return;
    const a = own(m[1]!);
    if (!a) return fail(400, "Not found or no album.update access");
    if (typeof body.albumName === "string") a.albumName = body.albumName;
    if (typeof body.description === "string") a.description = body.description;
    if (typeof body.albumThumbnailAssetId === "string") {
      if (!a.assetIds.includes(body.albumThumbnailAssetId)) return fail(400, "Invalid album thumbnail");
      covers.set(a.id, body.albumThumbnailAssetId);
    }
    updated.set(a.id, new Date().toISOString());
    return send(200, albumDto(a));
  }
  if (method === "DELETE" && (m = /^\/albums\/([^/]+)\/assets$/.exec(path))) {
    if (!need("albumAsset.delete")) return;
    const a = own(m[1]!);
    if (!a) return fail(400, "Not found or no albumAsset.delete access");
    const out = ((body.ids as string[]) ?? []).map((id) => {
      const i = a.assetIds.indexOf(id);
      if (i < 0) return { id, success: false, error: "not_found" };
      a.assetIds.splice(i, 1);
      return { id, success: true };
    });
    updated.set(a.id, new Date().toISOString());
    return send(200, out);
  }
  if (method === "POST" && path === "/search/metadata") {
    if (!need("asset.read")) return;
    let items = ASSETS.filter((a) => (body.isFavorite === undefined || a.isFavorite === body.isFavorite) && (!body.city || a.exifInfo.city === body.city));
    if (Array.isArray(body.albumIds)) {
      const inAll = body.albumIds.map((id: string) => new Set(own(id)?.assetIds ?? []));
      items = items.filter((a) => inAll.every((s: Set<string>) => s.has(a.id)));
    }
    items.sort((x, y) => (body.order === "asc" ? 1 : -1) * x.fileCreatedAt.localeCompare(y.fileCreatedAt));
    return send(200, { albums: page([], 1, 1), assets: page(items.map(strip), Math.max(1, Number(body.page ?? 1)), Math.min(Number(body.size ?? 250), 1000)) });
  }
  if (method === "POST" && path === "/search/smart") {
    if (!need("asset.read")) return;
    // Like CLIP: never empty, just ranked by similarity. Keyword hits first, then the rest in a stable "random" order.
    const words = String(body.query ?? "").toLowerCase().split(/\W+/).filter((w) => w.length > 2);
    const seed = [...String(body.query)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7);
    const ranked = ASSETS.map((a, i) => ({ a, s: words.filter((w) => a._desc.includes(w) || a._desc.includes(w.replace(/s$/, ""))).length + (((i * 2654435761) ^ seed) >>> 0) / 2 ** 33 }))
      .sort((x, y) => y.s - x.s).map((x) => strip(x.a));
    return send(200, { albums: page([], 1, 1), assets: { ...page(ranked, Math.max(1, Number(body.page ?? 1)), Math.min(Number(body.size ?? 100), 1000)), nextCursor: null } });
  }
  return upstream(req, res);
});

const port = Number(process.env.PORT ?? 2283);
server.listen(port, () => console.log(`Mock Immich (+ album editing) on http://localhost:${port}  (admin@example.com / admin)`));
