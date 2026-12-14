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

`dev/mock-immich-plus.ts` wraps ICA's `dev/mock-immich` and adds the endpoints this app needs that the mock doesn't have yet (see below).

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
2. **Missing album helpers in the SDK.** There's no `albums.update` (name, description, cover), `albums.removeAssets`, `albums.delete` or `albums.assets(id)`. The app calls them through `ctx.immich.request()` (`src/lib/immich.ts`). Listing an album's photos goes through `search.metadata({ albumIds })`, because it's unclear whether `GET /albums/:id` still includes assets in Immich v3+. An SDK helper should decide that once for every app.
3. **The `Album` type is thin.** `updatedAt`, `ownerId`, `albumUsers`/roles and `shared` are missing, so the app can't tell which shared albums it may edit ahead of time; it just shows Immich's error.
4. **The mock Immich lacks album editing.** It has no `PATCH /albums/:id` or `DELETE /albums/:id/assets`, `search/metadata` ignores `albumIds` and pagination, and smart search returns nothing for words that aren't in a photo's description (real CLIP always returns a ranked list). `dev/mock-immich-plus.ts` adds these and could be merged upstream.
5. **Resolved: the SDK is on npm** as `@immich-community-apps/sdk`, and this app uses it from there.
6. **TypeScript 7.0 + Svelte.** The workspace pins TypeScript 7.0.2, which `svelte-check` doesn't support (it needs TS 6 or 7.1+). Framework apps need TS 6 for now.
7. **`albumAsset.delete` is marked sensitive.** Users see a warning for "Remove photos from albums", although the photos stay in the library. Consider reserving that warning for actions that destroy data.
8. **Nice to have:** toasts with an action button (e.g. **Undo** after removing photos), and a better narrow-screen shell layout (the sidebar sits above the app frame and leaves it little room).
9. **App id.** This app uses `ica-album-wizard`, because `examples/album-wizard` already uses `album-wizard`. Ids can't change after release, so decide before publishing whether this app should take over `album-wizard`.
