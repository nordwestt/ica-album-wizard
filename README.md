# Album Wizard 🪄

The first official Immich Community App. Describe photos in plain words, pick the ones you love and turn them into an Immich album, then come back and tweak it any time.

- **My albums**: a gallery of your albums with cover photos. Albums made with the wizard get a 🤪/🌸 badge and remember the searches ("spells") that made them.
- **New album**: a search box with suggestions and a **Silly ↔ Nice** switch.
  - Silly: "cat in a box", "messy kitchen", "dog wearing sunglasses", "people sleeping on a sofa", …
  - Nice: "lake reflections", "golden hour", "misty mountains", "autumn leaves", …
  - 🔀 shows more ideas and 🎲 searches for something random. Picks stay in a **basket** across searches, so one album can mix several spells. The album gets a mood-appropriate name ("Cat in a Box: A Documentary" or "Moments of Golden Hour"); 🎲 suggests another one, or you can type your own. Confetti when it's created.
- **Edit album**: rename and change the description inline (saves when you press Enter or leave the field), ★ to choose the cover photo, select photos to remove from the album (they stay in your library), **✨ Add photos** to search for more (photos already in the album are greyed out), and tap a past spell to search for it again.
- Follows the host's light and dark themes, works on narrow screens and respects `prefers-reduced-motion`.

Settings (on the host's *Settings & data* page): starting mood, results per search and confetti.

## Permissions

`asset.read` (smart and metadata search), `asset.view` (thumbnails), `album.read`, `album.create`, `album.update` (rename, description, cover), `albumAsset.create`, `albumAsset.delete` (remove from album). The app can't delete albums or photos.

## Develop

The SDK comes from npm (`@immich-community-apps/sdk`). Only `pnpm mock` needs the [ICA repository](https://github.com/nordwestt/immich-community-apps) checked out next to this one, because it reuses ICA's mock Immich.

```bash
pnpm install
pnpm mock                       # mock Immich with album editing, on :2283 (admin@example.com / admin)
pnpm dev                        # Vite on :5174; register it in ICA → Add apps → Developer
pnpm build                      # svelte-check + vite build + ica-app validate
pnpm pack                       # → ica-app.zip, upload in ICA → Add apps → Upload .zip
```

`dev/mock-immich-plus.ts` starts ICA's `dev/mock-immich` with two sample albums. It needs the [ICA repository](https://github.com/nordwestt/immich-community-apps) checked out next to this one, at a recent `main`. Set `MOCK_SMART_SEARCH=keyword` to make smart search return only keyword matches, to see the "no results" state.

Stack: Svelte 5 + Vite, with `connect()` from the SDK (about 32 KB gzipped in total).

| Path | What |
|---|---|
| `src/App.svelte` | In-app router: `/`, `/new[/:q]`, `/album/:id`, `/album/:id/add[/:q]` |
| `src/routes/Gallery.svelte` | Album gallery |
| `src/routes/Wizard.svelte` | Search, suggestions, mood switch, basket; creates an album or adds to one |
| `src/routes/Editor.svelte` | Album editor |
| `src/lib/immich.ts` | Album calls the SDK doesn't wrap, plus the wizard metadata kept in `ctx.storage` |
| `src/lib/suggestions.ts` | Suggestion lists, copy, name generator |

## Release

`.github/workflows/release.yml` publishes releases on its own. Every push to `main` checks `version` in `public/ica-app.json`. If there's no release `v<version>` yet, it builds the app, creates the tag and attaches `ica-app.zip`, which ICA installs. To ship an update, bump `version` (and `package.json` to match) and push. Pushes that don't change the version are skipped. You can also run it from the Actions tab.

## Platform notes (for the ICA maintainers)

Things the app had to work around:

1. **Fixed in the shell (not released yet): `?query` used to be dropped from in-app paths.** `packages/web/src/App.svelte` cut the query off the app subpath, and `AppView` then sent the shortened path back to the app, which reloaded the screen without it. The app still puts search terms in a path segment (`/album/:id/add/golden%20hour`) so it works on older hosts, and it also accepts `?q=`.
2. **Fixed on ICA `main`, waiting for an SDK release: album helpers.** The SDK now has `albums.update`, `albums.removeAssets` and `albums.assets(id)`. They aren't in `@immich-community-apps/sdk` 1.0.0 on npm yet, so `src/lib/immich.ts` still calls the endpoints through `ctx.immich.request()`. Switch to the helpers once a newer SDK is published. There's still no `albums.delete`.
3. **Fixed on ICA `main`, waiting for an SDK release: the `Album` type.** It now has `updatedAt`, `ownerId`, `owner`, `albumUsers` with roles and `shared`, plus an `albumRole(album, userId)` helper. Once it's published, the gallery can drop its `updatedAt` cast and the editor can hide controls that a viewer, or an editor who doesn't own the album, can't use.
4. **Fixed: the mock Immich has album editing.** The upstream mock now handles everything `dev/mock-immich-plus.ts` used to add, so that file only seeds sample albums.
5. **Resolved: the SDK is on npm** as `@immich-community-apps/sdk`, and this app uses it from there.
6. **Documented: TypeScript 7.0 + Svelte.** `svelte-check` doesn't support TypeScript 7.0, so framework apps use TS 6. ICA's developer guide says so now.
7. **Fixed on ICA `main`: `albumAsset.delete` is no longer marked sensitive**, since the photos stay in the library.
8. **Nice to have:** toasts with an action button (e.g. **Undo** after removing photos), and a better narrow-screen shell layout (the sidebar sits above the app frame and leaves it little room).
9. **App id.** This app uses `ica-album-wizard`, because `examples/album-wizard` already uses `album-wizard`. Ids can't change after release, so decide before publishing whether this app should take over `album-wizard`.
