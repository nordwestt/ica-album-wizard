/**
 * Dev-only: ICA's mock Immich with two albums already in it, so the gallery isn't empty on first run.
 * Album editing, sharing roles, album-filtered metadata search and CLIP-like smart search are all in the
 * upstream mock now; it needs the ICA repository checked out next to this one, at a recent `main`.
 *
 *   PORT=2283 node dev/mock-immich-plus.ts      # admin@example.com / admin
 *   MOCK_SMART_SEARCH=keyword ...               # smart search returns only keyword matches ("no results" state)
 */
import { ASSETS, createMockImmich } from "../../immich-community-apps/dev/mock-immich/server.ts";

const mock = createMockImmich();
const admin = mock.users[0]!;
mock.albums.push(
  { id: crypto.randomUUID(), albumName: "Summer in Copenhagen", description: "", ownerId: admin.id, assetIds: [ASSETS[8]!.id, ASSETS[18]!.id, ASSETS[9]!.id, ASSETS[24]!.id], createdAt: "2025-07-02T10:00:00.000Z", albumUsers: [] },
  { id: crypto.randomUUID(), albumName: "Christmas", description: "Family, tree and far too much food", ownerId: admin.id, assetIds: [ASSETS[19]!.id, ASSETS[6]!.id, ASSETS[7]!.id], createdAt: "2025-12-27T10:00:00.000Z", albumUsers: [] },
);

const port = Number(process.env.PORT ?? 2283);
mock.server.listen(port, () => console.log(`Mock Immich (+ sample albums) on http://localhost:${port}  (admin@example.com / admin)`));
