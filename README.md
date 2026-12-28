# Album Wizard 🪄

The first official Immich Community App. It reads your library, finds the events in it and suggests an album for each one. You can also pick any period on a calendar, or describe photos in plain words.

- **Ideas**: albums waiting to be made, grouped by year, with filters for kind, year, place and person. ✕ hides an idea (and you can bring it back).
  - **Trips** and **day trips**: runs of photos away from home. Home is the area you photograph week after week; it's worked out from the photos and may change over the years. Places nearby that you visit all the time (work, grandparents) don't count as trips.
  - **Holidays**: Christmas, New Year's Eve, Easter, Halloween, and national days and school breaks for the country you live in. Jewish, Muslim and East Asian holidays can be switched on in the settings.
  - **Birthdays** and a baby's **first year**, for people with a birth date in Immich → People. The party is found even when it was a few days off.
  - **Big days**: days with far more photos than usual. Smart search tells what they show ("Wedding, 21 August 2021").
  - **Seasons & years** and **Through the years** ("Christmas through the years", places you keep going back to).
  - **Days that belong together are one idea**: a few days in a row with the same theme (one quiet day in between is fine on a trip), even when the camera didn't save locations.
  - **Combine** ideas yourself with ＋ on the cards, or add what happened around the same days from the album page.
  - Events that have an album already aren't suggested. If an album has only part of an event, the idea offers to add the rest.
- **Calendar**: a year at a glance, darker where there are more photos, with the events marked. Drag across days, click the first and the last one, use shift and the arrow keys, or choose an event or shortcut. Click a month's name to see it with pictures.
- **Making the album**: change the dates, narrow down by person, place or favourites, and choose *Everything*, *No near-duplicates* or *Highlights* (the best of every day, as many as you like). Click photos or whole days in and out, pick a title and a cover, and create a new album or add to one you have.
- **Search**: describe photos in plain words, with a **Silly ↔ Nice** switch for the suggestions. Picks stay in a **basket** across searches.
- **My albums**: all your albums. Rename, describe, change the cover, remove photos, add more.
- Follows the host's light and dark themes, works on narrow screens and with the keyboard, and respects `prefers-reduced-motion`.

Everything is worked out in the browser from what Immich already knows (dates, places, people). Nothing is sent anywhere else, and the library is read again on each visit, so there's no copy to go stale.

Settings (on the host's *Settings & data* page): naming events by what the photos show, which holidays to use, search mood, results per search and confetti.

## Permissions

`asset.read` (reading the library, smart search), `asset.view` (thumbnails), `person.read` (names and birth dates), `album.read`, `album.create`, `album.update` (rename, description, cover), `albumAsset.create`, `albumAsset.delete` (remove from album). The app can't delete albums or photos.

## Develop

The SDK comes from npm (`@immich-community-apps/sdk`). Only `pnpm mock` needs the [ICA repository](https://github.com/nordwestt/immich-community-apps) checked out next to this one, because it reuses ICA's mock Immich.

```bash
pnpm install
pnpm mock                       # mock Immich with eight years of family photos, on :2283 (admin@example.com / admin)
pnpm dev                        # Vite on :5174; register it in ICA → Add apps → Developer
pnpm build                      # svelte-check + vite build + ica-app validate
pnpm test                       # event detection, holidays and photo picking
pnpm run pack                   # (not "pnpm pack", which is pnpm's own command) → ica-app.zip, upload in ICA → Add apps → Upload .zip
```

`dev/mock-immich-life.ts` runs ICA's `dev/mock-immich` with an invented family's library: a move, trips, birthdays, bursts and a camera without GPS. It needs the [ICA repository](https://github.com/nordwestt/immich-community-apps) checked out next to this one, at a recent `main`. Set `MOCK_SMART_SEARCH=keyword` to see the "no results" state, or `off` for a server without machine learning.

Stack: Svelte 5 + Vite, with `connect()` from the SDK (about 65 KB gzipped in total).

| Path | What |
|---|---|
| `src/App.svelte` | In-app router: `/`, `/calendar[/:year[/:month]]`, `/make/idea/:key`, `/make/:from/:to`, `/new[/:q]`, `/albums`, `/album/:id`, `/album/:id/add[/:q]` |
| `src/lib/events.ts` | Finds the events. Pure functions, tested in `events.test.ts` |
| `src/lib/holidays.ts`, `src/lib/dates.ts` | Which holidays fall when, per country and tradition; calendar maths |
| `src/lib/curate.ts` | Near-duplicates and highlights |
| `src/lib/library.svelte.ts` | Reads photos, people and albums, and keeps the ideas up to date |
| `src/routes/Ideas.svelte`, `Calendar.svelte`, `Compose.svelte` | Suggestions, picking a period, making the album |
| `src/routes/Wizard.svelte` | Search, suggestions, mood switch, basket; creates an album or adds to one |
| `src/routes/Gallery.svelte`, `Editor.svelte` | Album gallery and editor |
| `src/lib/immich.ts` | Wizard metadata kept in `ctx.storage`, and album helpers |
| `src/lib/suggestions.ts` | Search suggestions, copy, name generator |

## Release

`.github/workflows/release.yml` publishes releases on its own. Every push to `main` checks `version` in `public/ica-app.json`. If there's no release `v<version>` yet, it builds the app, creates the tag and attaches `ica-app.zip`, which ICA installs. To ship an update, bump `version` (and `package.json` to match) and push. Pushes that don't change the version are skipped. You can also run it from the Actions tab.

The repository has the `immich-community-app` topic, so the app is listed in every ICA's App Store. The
[registry](https://github.com/nordwestt/immich-community-apps/tree/main/registry) picks up a new release within a
day. The release workflow warns if the topic goes missing.

## Platform notes (for the ICA maintainers)

Things the app had to work around:

1. **Fixed in the shell (not released yet): `?query` used to be dropped from in-app paths.** `packages/web/src/App.svelte` cut the query off the app subpath, and `AppView` then sent the shortened path back to the app, which reloaded the screen without it. The app still puts search terms in a path segment (`/album/:id/add/golden%20hour`) so it works on older hosts, and it also accepts `?q=`.
2. **Fixed in SDK 1.1.0: album helpers.** The app uses `albums.update`, `albums.removeAssets` and `albums.assets(id)`. There's still no `albums.delete`.
3. **Fixed in SDK 1.1.0: the `Album` type.** It has `updatedAt`, `owner` and `albumUsers` with roles. The editor uses `albumRole()` to hide controls the user can't use: viewers can only look, and editors of someone else's album can add and remove photos but can't rename it, change its description or set its cover.
4. **Fixed: the mock Immich has album editing.** The upstream mock now handles everything the old `dev/mock-immich-plus.ts` used to add, so this app's mock only supplies the photo library, people and sample albums.
5. **Resolved: the SDK is on npm** as `@immich-community-apps/sdk`, and this app uses it from there.
6. **Documented: TypeScript 7.0 + Svelte.** `svelte-check` doesn't support TypeScript 7.0, so framework apps use TS 6. ICA's developer guide says so now.
7. **Fixed on ICA `main` (needs a host update): `albumAsset.delete` is no longer marked sensitive**, since the photos stay in the library.
8. **Nice to have:** toasts with an action button (e.g. **Undo** after removing photos), and a better narrow-screen shell layout (the sidebar sits above the app frame and leaves it little room).
9. **App id.** This app uses `ica-album-wizard`, because `examples/album-wizard` already uses `album-wizard`. Ids can't change after release, so decide before publishing whether this app should take over `album-wizard`.
10. **The dock covers the bottom of the frame.** The developer guide says the frame ends above the dock, but it floats over the app. Anything pinned to the bottom uses `--dock` (in `src/app.css`) to stay clear of it.
