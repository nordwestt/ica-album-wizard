/** Reads the library once per visit, keeps it in memory and turns it into album suggestions. */
import { ctx, settings } from "./app.svelte.ts";
import { today } from "./dates.ts";
import { describeError } from "./errors.ts";
import { THEMES, analyze, combineIdeas, themeDepth, toPhoto, type AlbumInfo, type Analysis, type Person, type Photo, type Suggestion } from "./events.ts";
import { wizardAlbums } from "./immich.ts";
import { albumRole } from "@immich-community-apps/sdk";

const PAGE = 1000;
const MAX_ALBUMS = 400;

export const library = $state<{
  phase: "idle" | "photos" | "albums" | "themes" | "done"; count: number;
  /** Whether the existing albums are known (or can't be read), so nothing is offered twice. */
  albumsRead: boolean;
  /** How far back photos have been read (the scan runs from new to old). */
  reached: number | null;
  error: string | null; albumsFailed: boolean;
}>({ phase: "idle", count: 0, albumsRead: false, reached: null, error: null, albumsFailed: false });

const byId = new Map<string, Photo>();
let sorted = $state.raw<Photo[]>([]);
let perDay = $state.raw<Map<number, Photo[]>>(new Map());
let result = $state.raw<Analysis>({ suggestions: [], done: [], home: null, locatedShare: 0 });
let persons = $state.raw<Person[]>([]);
let albumList = $state.raw<AlbumInfo[]>([]);
let themes = new Map<string, Set<string>>();
let dismissed = new Set<string>();
let made = new Set<string>();

/** All photos in time order. */
export const photos = () => sorted;
export const photo = (id: string) => byId.get(id);
export const photosByDay = () => perDay;
export const analysis = () => result;
export const people = () => persons;
/** Albums photos can be added to. */
export const editableAlbums = () => albumList.filter((a) => a.canAdd);
export const albumsOfPhoto = (id: string) => albumList.filter((a) => a.members.has(id));
export const personName = (id: string) => persons.find((p) => p.id === id)?.name || null;

/** The idea with this key; several keys joined by "|" give one combined idea. Null until all of them are found. */
export function findIdea(key: string, partly = false): Suggestion | null {
  const keys = key.split("|"), found = result.suggestions.filter((s) => keys.includes(s.key));
  return found.length && (partly || found.length === keys.length) ? combineIdeas(found, sorted) : null;
}

/** Whether everything from `day` on has been read. */
export const isRead = (day: number) => library.phase !== "idle" && (library.phase !== "photos" || (library.reached !== null && library.reached < day));

function refreshPhotos(): void {
  sorted = [...byId.values()].sort((a, b) => a.t - b.t);
  const m = new Map<number, Photo[]>();
  for (const p of sorted) { const d = m.get(p.day); if (d) d.push(p); else m.set(p.day, [p]); }
  perDay = m;
}

function refreshIdeas(): void {
  const s = settings();
  result = analyze(sorted, {
    people: persons, albums: albumList, themes, dismissed, made, now: today(),
    traditions: { western: s.holidaysWestern !== false, jewish: !!s.holidaysJewish, muslim: !!s.holidaysMuslim, lunar: !!s.holidaysLunar },
    // An event is complete once the scan is well past its start.
    ...(library.phase === "photos" && library.reached !== null ? { since: library.reached + 6 } : {}),
  });
}

/** Called when the user changes the app's settings while it's open. */
export function settingsChanged(): void {
  if (library.phase !== "idle") refreshIdeas();
}

let running: Promise<void> | null = null;
/** Starts the scan on first use; later calls join it. */
export function scan(): Promise<void> {
  return (running ??= run());
}
export function rescan(): Promise<void> {
  if (running && library.phase !== "done" && !library.error) return running;
  return (running = run());
}

async function run(): Promise<void> {
  const c = ctx();
  Object.assign(library, { phase: "photos", count: 0, albumsRead: false, reached: null, error: null, albumsFailed: false });
  byId.clear();
  themes = new Map();
  try {
    // Alongside the photos: ideas may show up before the albums are known, but they can't be made until then.
    const albums = loadAlbums();
    await Promise.all([loadPeople(), loadChoices()]);
    let nextRefresh = 1;
    for (let page = 1; ; page++) {
      const r = await c.immich.search.metadata({ size: PAGE, page, order: "desc", withExif: true, withPeople: true, visibility: "timeline" });
      // Partners' photos turn up in search too; the ideas are about your own.
      for (const a of r.items) if (!a.ownerId || a.ownerId === c.user.id) byId.set(a.id, toPhoto(a));
      library.count = byId.size;
      const last = r.items.at(-1);
      if (last) library.reached = toPhoto(last).day;
      if (!r.nextPage || !last) break;
      // Show ideas early, but less and less often: each round costs more as the library grows.
      if (page === nextRefresh) { refreshPhotos(); refreshIdeas(); nextRefresh *= 2; }
    }
    refreshPhotos();
    library.phase = "albums";
    refreshIdeas();
    await albums;
    refreshIdeas();
    if (settings().readScenes !== false && byId.size) {
      library.phase = "themes";
      await loadThemes();
    }
    library.phase = "done";
    refreshIdeas();
  } catch (e) {
    library.error = describeError(e);
  }
}

async function loadPeople(): Promise<void> {
  const c = ctx();
  if (!c.permissions.immich.includes("person.read")) return;
  try {
    const out: Person[] = [];
    for (let page = 1; page <= 20; page++) {
      const r = await c.immich.people.list({ page, size: 500 });
      for (const p of r.people) {
        const b = /^(\d{4})-(\d\d)-(\d\d)/.exec(p.birthDate ?? "");
        if (p.name && !p.isHidden) out.push({ id: p.id, name: p.name, birth: b ? { y: +b[1]!, m: +b[2]!, d: +b[3]! } : null });
      }
      if (!(r as { hasNextPage?: boolean }).hasNextPage) break;
    }
    persons = out;
  } catch (e) {
    console.warn("People could not be read", e); // birthdays are missing then; everything else works
  }
}

/** Without the albums, ideas may repeat what's already there, so failing is worth telling. */
async function loadAlbums(): Promise<void> {
  const c = ctx();
  try {
    const queue = (await c.immich.albums.list()).filter((a) => a.assetCount > 0).sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")).slice(0, MAX_ALBUMS);
    const mayAdd = c.permissions.immich.includes("albumAsset.create");
    const out: AlbumInfo[] = [];
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let a = queue.shift(); a; a = queue.shift()) {
        const members = new Set<string>();
        for (let page = 1; page <= 50; page++) {
          const r = await c.immich.albums.assets(a.id, { page, size: PAGE });
          r.items.forEach((x) => members.add(x.id));
          if (!r.nextPage) break;
        }
        const role = albumRole(a, c.user.id);
        out.push({ id: a.id, name: a.albumName, members, canAdd: mayAdd && (role === "owner" || role === "editor") });
      }
    }));
    albumList = out.sort((a, b) => a.name.localeCompare(b.name));
    // An album that was deleted since makes its idea available again.
    const metas = await wizardAlbums(c).catch(() => new Map());
    const alive = new Set(out.map((a) => a.id));
    made = new Set([...metas].filter(([id, m]) => m.key && alive.has(id)).flatMap(([, m]) => (m.key as string).split("|"))); // combined ideas are remembered together
  } catch (e) {
    console.warn("Albums could not be read", e);
    library.albumsFailed = true;
  } finally {
    library.albumsRead = true;
    if (sorted.length) refreshIdeas();
  }
}

/** Smart search says what events look like. When it's switched off, ideas are just named by date and place. */
async function loadThemes(): Promise<void> {
  const c = ctx();
  const size = themeDepth(byId.size);
  const queue = [...THEMES];
  const out = new Map<string, Set<string>>();
  let broken = false;
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let t = queue.shift(); t && !broken; t = queue.shift()) {
      try {
        const r = await c.immich.search.smart({ query: t.query, size, page: 1 });
        out.set(t.id, new Set(r.items.map((a) => a.id)));
      } catch (e) { broken = true; console.warn("Smart search is unavailable", e); }
    }
  }));
  themes = out;
}

// ---- what the user decided

async function loadChoices(): Promise<void> {
  dismissed = new Set((await ctx().storage.get<string[]>("dismissed").catch(() => undefined)) ?? []);
}
export async function setDismissed(key: string, on: boolean): Promise<void> {
  if (on) dismissed.add(key); else dismissed.delete(key);
  refreshIdeas();
  await ctx().storage.set("dismissed", [...dismissed].slice(-5000));
}
export async function clearDismissed(): Promise<void> {
  dismissed.clear();
  refreshIdeas();
  await ctx().storage.delete("dismissed");
}
let dismissedCount = $derived.by(() => { void result; return dismissed.size; });
export const hiddenCount = () => dismissedCount;

/** Keeps the ideas right after an album was made, filled or edited, without a new scan. */
export function noteAlbum(id: string, name: string, added: string[], key?: string): void {
  const old = albumList.find((a) => a.id === id);
  const next: AlbumInfo = { id, name, members: new Set([...(old?.members ?? []), ...added]), canAdd: old?.canAdd ?? true };
  albumList = [...albumList.filter((a) => a.id !== id), next].sort((a, b) => a.name.localeCompare(b.name));
  key?.split("|").forEach((k) => made.add(k));
  if (library.phase !== "idle") refreshIdeas();
}
export function noteRemoved(id: string, removed: string[]): void {
  const old = albumList.find((a) => a.id === id);
  if (!old) return;
  const gone = new Set(removed);
  albumList = albumList.map((a) => (a === old ? { ...old, members: new Set([...old.members].filter((m) => !gone.has(m))) } : a));
  refreshIdeas();
}
