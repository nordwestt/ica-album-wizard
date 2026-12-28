/**
 * Finds the events in a photo library: trips, day trips, holidays, birthdays, big days, seasons and traditions.
 *
 * Pure functions over plain data, so all of it can be tested without Immich. The idea:
 *   1. Work out where home is: the area that keeps coming back week after week (it may change over the years).
 *   2. Consecutive photos away from home become trips (overnight) or day trips.
 *   3. Holidays come from the calendar, birthdays from the birth dates in Immich → People.
 *   4. What's left are days with far more photos than usual.
 *   5. Existing albums are compared, so nothing is suggested twice, and albums that miss photos can be completed.
 */
import type { Asset } from "@immich-community-apps/sdk";
import { DAY, fmt, monthName, monthOf, rangeLabel, toDay, today, weekday, yearOf } from "./dates.ts";
import { DEFAULT_TRADITIONS, holidaysOf, seasonOf, type Holiday, type Traditions } from "./holidays.ts";

export interface Photo {
  id: string;
  /** Local wall-clock time, as if it were UTC. */
  t: number;
  /** The day it belongs to. A day runs until 4 in the morning, so a party stays in one piece. */
  day: number;
  lat: number | null; lon: number | null;
  city: string | null; state: string | null; country: string | null;
  people: string[];
  fav: boolean; video: boolean;
  name: string; hash: string | null;
}
export interface Person { id: string; name: string; birth: { y: number; m: number; d: number } | null }
export interface AlbumInfo { id: string; name: string; members: Set<string>; canAdd: boolean }

export type Kind = "trip" | "daytrip" | "holiday" | "birthday" | "day" | "season" | "tradition";

export interface Suggestion {
  /** Stable across scans; used to remember what was dismissed or made. */
  key: string;
  kind: Kind;
  icon: string;
  title: string;
  /** Other good names, for the composer. */
  titles: string[];
  from: number; to: number;
  /** Chronological. */
  ids: string[];
  cover: string[];
  places: string[];
  people: string[];
  /** One line on why this was suggested. */
  why: string;
  score: number;
  /** Spread over separate dates (e.g. every Christmas), so the range isn't one period. */
  scattered?: boolean;
  /** Set when an album of this event exists but misses photos. */
  grow?: { albumId: string; albumName: string; missing: string[] };
}

export const KINDS: Record<Kind, { label: string; plural: string; icon: string; color: string }> = {
  trip: { label: "Trip", plural: "Trips", icon: "🧳", color: "#3b82f6" },
  daytrip: { label: "Day trip", plural: "Day trips", icon: "🥾", color: "#10a37f" },
  holiday: { label: "Holiday", plural: "Holidays", icon: "🎄", color: "#dc4c4c" },
  birthday: { label: "Birthday", plural: "Birthdays", icon: "🎂", color: "#d946a6" },
  day: { label: "Big day", plural: "Big days", icon: "📸", color: "#e08a12" },
  season: { label: "Highlights", plural: "Seasons & years", icon: "☀️", color: "#7c6cf0" },
  tradition: { label: "Through the years", plural: "Through the years", icon: "🔁", color: "#64748b" },
};

export function toPhoto(a: Asset): Photo {
  const e = a.exifInfo;
  const t = Date.parse(a.localDateTime);
  const located = e?.latitude != null && e.longitude != null && (e.latitude !== 0 || e.longitude !== 0);
  return {
    id: a.id, t, day: Math.floor((t - 4 * 3_600_000) / DAY),
    lat: located ? e!.latitude! : null, lon: located ? e!.longitude! : null,
    city: e?.city ?? null, state: e?.state ?? null, country: e?.country ?? null,
    people: a.people?.map((p) => p.id) ?? [], fav: a.isFavorite, video: a.type === "VIDEO", name: a.originalFileName, hash: a.thumbhash,
  };
}

// ---------------------------------------------------------------- themes (what the pictures show)

export interface Theme { id: string; icon: string; query: string; label: string; trip?: string;
  /** For several days in a row. */
  days?: string }
/** Smart search is asked for each of these; an event where many of the best matches fall together gets the label. */
export const THEMES: Theme[] = [
  { id: "birthday", icon: "🎂", query: "birthday party with a cake and candles", label: "Birthday party" },
  { id: "wedding", icon: "💍", query: "wedding ceremony with bride and groom", label: "Wedding" },
  { id: "graduation", icon: "🎓", query: "graduation celebration with student cap", label: "Graduation" },
  { id: "concert", icon: "🎤", query: "concert stage with lights and crowd", label: "Concert" },
  { id: "beach", icon: "🏖️", query: "people at the beach by the sea", label: "Beach day", days: "Beach days", trip: "Beach holiday" },
  { id: "ski", icon: "⛷️", query: "skiing on a snowy slope", label: "Ski day", days: "Ski days", trip: "Ski trip" },
  { id: "snow", icon: "☃️", query: "children playing in the snow", label: "Snow day", days: "Snow days" },
  { id: "hike", icon: "🥾", query: "hiking on a trail in nature with backpacks", label: "Hike", days: "Hiking days", trip: "Hiking trip" },
  { id: "zoo", icon: "🦁", query: "animals at the zoo", label: "Zoo visit" },
  { id: "amusement", icon: "🎡", query: "amusement park rides and roller coaster", label: "Amusement park" },
  { id: "camping", icon: "⛺", query: "camping with a tent", label: "Camping", trip: "Camping trip" },
  { id: "garden", icon: "🍔", query: "barbecue with friends in the garden", label: "Garden party" },
  { id: "boat", icon: "⛵", query: "sailing on a boat", label: "Boat trip", trip: "Sailing trip" },
  { id: "sport", icon: "⚽", query: "sports match on a field", label: "Match day" },
];
/** How many of a theme's best matches to trust: about 1 % of the library. */
export const themeDepth = (libraryPhotos: number) => Math.min(150, Math.max(12, Math.round(libraryPhotos * 0.01)));

function themeOf(ps: Photo[], themes: Map<string, Set<string>>, minHits = 3): Theme | null {
  let best: Theme | null = null, bestHits = Math.max(minHits - 1, ps.length * 0.15);
  for (const th of THEMES) {
    const ids = themes.get(th.id);
    if (!ids) continue;
    let hits = 0;
    for (const p of ps) if (ids.has(p.id)) hits++;
    if (hits > bestHits) { best = th; bestHits = hits; }
  }
  return best;
}

// ---------------------------------------------------------------- geography

export function km(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = Math.PI / 180;
  const s = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}

export interface Home { lat: number; lon: number; city: string | null; country: string | null }
type Cell = { weeks: Set<number>; lat: number; lon: number; n: number };
const STEP = 0.2; // degrees, ~20 km
const halfYear = (day: number) => yearOf(day) * 2 + (monthOf(day) > 6 ? 1 : 0);
const cellKey = (lat: number, lon: number) => Math.round(lat / STEP) * 10_000 + Math.round(lon / STEP);

/** Where home was during each half-year: the area photographed in the most different weeks, looking half a year around. */
export interface Homes {
  at(day: number): Home | null;
  /** That home plus those of the half-years before and after, because people don't move on 1 January or 1 July. */
  around(day: number): Home[];
}
export function findHomes(photos: Photo[]): Homes {
  const byHalf = new Map<number, Map<number, Cell>>();
  for (const p of photos) {
    if (p.lat === null || p.lon === null) continue;
    const h = halfYear(p.day);
    let cells = byHalf.get(h);
    if (!cells) byHalf.set(h, (cells = new Map()));
    const k = cellKey(p.lat, p.lon);
    let c = cells.get(k);
    if (!c) cells.set(k, (c = { weeks: new Set(), lat: 0, lon: 0, n: 0 }));
    c.weeks.add(Math.floor((p.day + 3) / 7)); c.lat += p.lat; c.lon += p.lon; c.n++;
  }
  const best = (halves: number[]): { home: Home; weeks: number } | null => {
    const cells = new Map<number, Cell>();
    for (const h of halves) for (const [k, c] of byHalf.get(h) ?? []) {
      const m = cells.get(k);
      if (!m) cells.set(k, { ...c, weeks: new Set(c.weeks) });
      else { c.weeks.forEach((w) => m.weeks.add(w)); m.lat += c.lat; m.lon += c.lon; m.n += c.n; }
    }
    let top: { weeks: number; n: number; group: Cell[] } | null = null;
    for (const [k, c] of cells) {
      const group = [c];
      for (const dy of [-10_000, 0, 10_000]) for (const dx of [-1, 0, 1]) { const o = dx || dy ? cells.get(k + dy + dx) : undefined; if (o) group.push(o); }
      const weeks = new Set(group.flatMap((g) => [...g.weeks])).size;
      const n = c.n;
      if (!top || weeks > top.weeks || (weeks === top.weeks && n > top.n)) top = { weeks, n, group };
    }
    if (!top) return null;
    // The busiest cell of the group is home itself; its neighbours only helped it win.
    const c = top.group.reduce((a, b) => (b.weeks.size > a.weeks.size ? b : a));
    return { home: { lat: c.lat / c.n, lon: c.lon / c.n, city: null, country: null }, weeks: top.weeks };
  };
  const overall = best([...byHalf.keys()])?.home ?? null;
  const homes = new Map<number, Home>();
  for (const h of byHalf.keys()) {
    const b = best([h - 1, h, h + 1]);
    if (b && b.weeks >= 6) homes.set(h, b.home); // too little to go on: use the overall home instead
  }
  // Name each home after what its photos say.
  const names = new Map<Home, Photo[]>();
  const lookup = (day: number) => homes.get(halfYear(day)) ?? overall;
  for (const p of photos) {
    const h = p.lat === null ? null : lookup(p.day);
    if (!h || km(h.lat, h.lon, p.lat!, p.lon!) > 20) continue;
    const l = names.get(h);
    if (l) l.push(p); else names.set(h, [p]);
  }
  for (const [h, ps] of names) { h.city = tally(ps, (p) => p.city)[0]?.[0] ?? null; h.country = tally(ps, (p) => p.country)[0]?.[0] ?? null; }
  const near = new Map<number, Home[]>();
  return {
    at: lookup,
    around(day) {
      const h = halfYear(day);
      let l = near.get(h);
      if (!l) near.set(h, (l = [...new Set([homes.get(h) ?? overall, homes.get(h - 1), homes.get(h + 1)])].filter((x): x is Home => !!x)));
      return l;
    },
  };
}

/** Values by how many photos have them, most common first. */
export function tally(ps: Photo[], f: (p: Photo) => string | null): [string, number][] {
  const m = new Map<string, number>();
  for (const p of ps) { const v = f(p); if (v) m.set(v, (m.get(v) ?? 0) + 1); }
  return [...m].sort((a, b) => b[1] - a[1]);
}

const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} & ${xs.at(-1)}`);

/** The best short name for where these photos were taken: "Rome", "Rome & Florence", "Tuscany", "Austria & Italy". */
export function placeName(ps: Photo[], homeCountry: string | null): string | null {
  const total = ps.filter((p) => p.city || p.country).length;
  if (!total) return null;
  const countries = tally(ps, (p) => p.country);
  // Home soil on the way out doesn't belong in the name of a trip abroad.
  const abroad = countries.filter(([c]) => c !== homeCountry);
  const named = (abroad.reduce((s, [, n]) => s + n, 0) >= total * 0.4 ? abroad : countries).filter(([, n]) => n >= total * 0.1);
  if (named.length >= 2) return named.length <= 3 ? list(named.map(([c]) => c)) : `${named[0]![0]}, ${named[1]![0]} & more`;
  const country = named[0]?.[0] ?? null;
  const here = country ? ps.filter((p) => p.country === country) : ps;
  const n = here.length;
  const cities = tally(here, (p) => p.city);
  const [a, b] = cities;
  if (a && a[1] >= n * 0.55) return a[0];
  if (a && b && a[1] + b[1] >= n * 0.75 && b[1] >= n * 0.2) return `${a[0]} & ${b[0]}`;
  const state = tally(here, (p) => p.state)[0];
  if (state && state[1] >= n * 0.7) return state[0];
  return country && country !== homeCountry ? country : (a?.[0] ?? country);
}

// ---------------------------------------------------------------- the analysis

export interface Context {
  people?: Person[];
  albums?: AlbumInfo[];
  themes?: Map<string, Set<string>>;
  traditions?: Traditions;
  dismissed?: Set<string>;
  /** Keys of suggestions an album was made from (and still exists). */
  made?: Set<string>;
  /** Only the part of the library from this day on has been read. */
  since?: number;
  now?: number;
}
/** An event that already has its album: nothing to suggest, but worth showing on the calendar. */
export interface DoneEvent { key: string; kind: Kind; icon: string; title: string; from: number; to: number; album: { id: string; name: string } | null }
export interface Analysis { suggestions: Suggestion[]; done: DoneEvent[]; home: Home | null; locatedShare: number }

type Draft = Omit<Suggestion, "ids" | "cover" | "places" | "people" | "title"> & { photos: Photo[]; people?: string[]; theme?: Theme | null };

export function analyze(photos: Photo[], opts: Context = {}): Analysis {
  if (!photos.length) return { suggestions: [], done: [], home: null, locatedShare: 0 };
  const now = opts.now ?? today();
  const since = opts.since ?? -Infinity;
  const themes = opts.themes ?? new Map<string, Set<string>>();
  const people = new Map((opts.people ?? []).filter((p) => p.name).map((p) => [p.id, p]));
  const homes = findHomes(photos);
  const homeAt = homes.at;
  const homeNow = homeAt(photos.at(-1)!.day);
  const south = (homeNow?.lat ?? 1) < 0;

  // Photos are in time order, so a period is a slice.
  const at = (day: number) => {
    let lo = 0, hi = photos.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (photos[mid]!.day < day) lo = mid + 1; else hi = mid; }
    return lo;
  };
  const between = (from: number, to: number) => photos.slice(at(from), at(to + 1));
  const drafts: Draft[] = [];
  const firstYear = yearOf(photos[0]!.day), lastYear = yearOf(photos.at(-1)!.day);
  const holidays: Holiday[] = [];
  for (let y = firstYear - 1; y <= lastYear; y++) holidays.push(...holidaysOf(y, homeAt(toDay(y, 7, 1))?.country ?? null, opts.traditions ?? DEFAULT_TRADITIONS));

  const commonPeople = (ps: Photo[], share: number) => {
    const m = new Map<string, number>();
    for (const p of ps) for (const id of p.people) if (people.has(id)) m.set(id, (m.get(id) ?? 0) + 1);
    return [...m].filter(([, n]) => n >= Math.max(2, ps.length * share)).sort((a, b) => b[1] - a[1]).map(([id]) => people.get(id)!.name);
  };

  // ---- trips and day trips
  const awayOn = new Set<number>(); // days explained by a trip
  const trips: { from: number; to: number; place: string }[] = [];
  const segments = awaySegments(photos, homes);
  for (const s of segments) {
    const { from, to, distance } = s;
    const nights = to - from;
    const ps = s.photos;
    const home = homeAt(from);
    const place = placeName(ps, home?.country ?? null) ?? "somewhere new";
    const theme = themeOf(ps, themes);
    const y = yearOf(from);
    if (nights > 0 && distance >= 25 && ps.length >= 8) {
      for (let d = from; d <= to; d++) awayOn.add(d);
      const holiday = holidays.find((h) => h.major && h.from >= from - 1 && h.to <= to + 1);
      const weekend = nights <= 3 && Array.from({ length: nights }, (_, i) => weekday(from + i)).includes(6);
      const season = seasonOf(from + (nights >> 1), south && (tally(ps, (p) => p.country)[0]?.[0] ?? null) === homeNow?.country);
      const weeks = Math.round((nights + 1) / 7);
      const titles = [
        ...(holiday ? [`${holiday.name} in ${place} ${yearOf(holiday.from)}`] : []),
        ...(weekend ? [`Weekend in ${place}, ${fmt(from, { month: "long", year: "numeric" })}`] : []),
        `${place} ${y}`,
        ...(theme?.trip ? [`${theme.trip}: ${place} ${y}`] : []),
        `${place}, ${fmt(from + (nights >> 1), { month: "long", year: "numeric" })}`,
        ...(nights >= 5 ? [`${season} in ${place} ${y}`] : []),
        ...(nights >= 12 && nights <= 32 ? [`${["", "", "Two", "Three", "Four"][weeks] ?? weeks} weeks in ${place}`] : []),
        `Our ${nights >= 4 ? "trip" : "getaway"} to ${place}`,
      ];
      const foreign = (tally(ps, (p) => p.country)[0]?.[0] ?? null) !== (home?.country ?? null);
      trips.push({ from, to, place });
      drafts.push({
        key: `away:${from}`, kind: "trip", icon: theme?.trip ? theme.icon : holiday ? holiday.icon : foreign ? "✈️" : "🧳", titles, from, to, photos: ps,
        why: `${nights} night${nights === 1 ? "" : "s"}, ${Math.round(distance / (distance > 200 ? 50 : 10)) * (distance > 200 ? 50 : 10)} km from ${home?.city ?? "home"}`,
        score: 40 + Math.min(nights, 14) * 1.5 + (foreign ? 12 : 0),
      });
    } else if (nights === 0 && distance >= 25 && ps.length >= 8) {
      awayOn.add(from);
      const dayLabel = fmt(from, { day: "numeric", month: "long", year: "numeric" });
      drafts.push({
        key: `away:${from}`, kind: "daytrip", icon: theme?.icon ?? "🥾", from, to, photos: ps, theme,
        titles: [...(theme ? [`${theme.label} in ${place}, ${fmt(from, { month: "long", year: "numeric" })}`] : []), `Day trip to ${place}, ${dayLabel}`, `${place}, ${dayLabel}`, `A ${fmt(from, { weekday: "long" })} in ${place}`],
        why: `A day out, ${Math.round(distance / 5) * 5} km from ${home?.city ?? "home"}`,
        score: 18 + (theme ? 6 : 0),
      });
    }
  }

  // ---- what an ordinary day looks like
  const daily = new Map<number, Photo[]>();
  for (const p of photos) if (!awayOn.has(p.day)) { const d = daily.get(p.day); if (d) d.push(p); else daily.set(p.day, [p]); }
  const counts = [...daily.values()].map((d) => d.length).sort((a, b) => a - b);
  const usual = counts[counts.length >> 1] ?? 0;
  /** Photos to expect per day, counting the days without any. */
  const rate = daily.size < 20 ? 0 : (usual * daily.size) / Math.max(1, photos.at(-1)!.day - photos[0]!.day + 1);

  // ---- holidays
  const claimed = new Set<number>(); // days at home that already have an album idea
  const through = new Map<string, { h: Holiday; photos: Photo[]; years: Set<number> }>();
  for (const h of holidays) {
    if (h.from > now) continue;
    const ps = between(h.from, h.to);
    if (h.major && ps.length >= 3) {
      const t = through.get(h.id) ?? { h, photos: [], years: new Set<number>() };
      t.photos.push(...ps); t.years.add(yearOf(h.from));
      through.set(h.id, t);
    }
    // More than ordinary life would have given on those days anyway.
    if (ps.length < Math.max(h.min, rate * (h.to - h.from + 1) * 1.6)) continue;
    if (ps.filter((p) => awayOn.has(p.day)).length > ps.length * 0.5) continue; // the trip covers it
    for (let d = h.from; d <= h.to; d++) claimed.add(d);
    const y = yearOf(h.from), who = commonPeople(ps, 0.2);
    drafts.push({
      key: `holiday:${h.id}:${y}`, kind: "holiday", icon: h.icon, from: h.from, to: h.to, photos: ps,
      titles: [`${h.name} ${y}`, ...(who.length ? [`${h.name} with ${list(who.slice(0, 3))} ${y}`] : []), `${h.name} at home ${y}`],
      why: h.from === h.to ? fmt(h.from, { weekday: "long", day: "numeric", month: "long" }) : `${h.name} was ${rangeLabel(h.from, h.to)}`,
      score: h.major ? 34 : 20,
    });
  }

  // ---- birthdays and first years
  const personPhotos = new Map<string, Photo[]>();
  for (const p of photos) for (const id of p.people) if (people.get(id)?.birth) { const l = personPhotos.get(id); if (l) l.push(p); else personPhotos.set(id, [p]); }
  for (const [id, mine] of personPhotos) {
    const { name, birth } = people.get(id)!;
    const born = toDay(birth!.y, birth!.m, birth!.d);
    const perDay = new Map<number, number>();
    for (const p of mine) perDay.set(p.day, (perDay.get(p.day) ?? 0) + 1);
    const parties: Photo[] = []; let count = 0;
    for (let y = Math.max(firstYear, birth!.y + 1); y <= lastYear; y++) {
      const age = y - birth!.y;
      const bday = toDay(y, birth!.m, birth!.m === 2 && birth!.d === 29 && new Date(Date.UTC(y, 2, 0)).getUTCDate() === 28 ? 28 : birth!.d);
      let day: number | null = (perDay.get(bday) ?? 0) >= 2 ? bday : null;
      if (day === null) {
        // The party is often a few days off: a day that looks like a birthday party, or else a busy weekend day at home.
        const cakes = themes.get("birthday");
        let bestN = 0;
        for (let d = bday - 7; d <= bday + 9; d++) {
          const n = perDay.get(d) ?? 0;
          if (n < 5) continue;
          const ps = between(d, d);
          if (ps.length < 12) continue;
          const looks = !!cakes && ps.filter((p) => cakes.has(p.id)).length >= 3;
          if (!looks && (weekday(d) % 6 !== 0 || awayOn.has(d) || claimed.has(d))) continue;
          if (n + (looks ? 1000 : 0) > bestN) { bestN = n + (looks ? 1000 : 0); day = d; }
        }
      }
      if (day === null) continue;
      const ps = between(day, day);
      if (ps.length < 5) continue;
      claimed.add(day);
      parties.push(...ps); count++;
      const round = age % 10 === 0;
      drafts.push({
        key: `birthday:${id}:${y}`, kind: "birthday", icon: "🎂", from: day, to: day, photos: ps, people: [name],
        titles: [`${name} turns ${age}`, `${name}'s ${ordinal(age)} birthday`, `Happy birthday, ${name}! ${y}`],
        why: day === bday ? `${name} turned ${age} this day` : `Looks like the party for ${name}'s birthday on ${fmt(bday, { day: "numeric", month: "long" })}`,
        score: 26 + (round ? 10 : age <= 12 ? 6 : 0),
      });
    }
    if (count >= 3 && since === -Infinity) drafts.push({
      key: `birthdays:${id}`, kind: "tradition", icon: "🎂", from: parties[0]!.day, to: parties.at(-1)!.day, photos: dedupe(parties), people: [name], scattered: true,
      titles: [`${name}'s birthdays`, `${name} through the years`], why: `${count} birthdays, side by side`, score: 24 + count,
    });
    const first = mine.filter((p) => p.day >= born && p.day < born + 366);
    if (first.length >= 30 && born >= since && now >= born + 365) drafts.push({
      key: `firstyear:${id}`, kind: "birthday", icon: "👶", from: first[0]!.day, to: first.at(-1)!.day, photos: first, people: [name], scattered: true,
      titles: [`${name}'s first year`, `Welcome, ${name}`, `${name}, 0–12 months`], why: `Every photo of ${name} from birth to the first birthday`, score: 52,
    });
  }

  // ---- big days at home
  const busy = Math.max(15, usual * 4);
  const big: Draft[] = [];
  for (const [day, ps] of daily) {
    if (claimed.has(day)) continue;
    const theme = themeOf(ps, themes, 4);
    if (ps.length < (theme ? Math.max(8, busy / 2) : busy)) continue;
    const who = commonPeople(ps, 0.25), wd = fmt(day, { weekday: "long" }), date = fmt(day, { day: "numeric", month: "long", year: "numeric" });
    const city = placeName(ps, homeAt(day)?.country ?? null);
    big.push({
      key: `day:${day}`, kind: "day", icon: theme?.icon ?? "📸", from: day, to: day, photos: ps, theme,
      titles: [
        ...(theme ? [`${theme.label}, ${date}`] : []),
        ...(who.length ? [`A day with ${list(who.slice(0, 3))}, ${date}`] : []),
        ...(city ? [`${wd} in ${city}, ${date}`] : []),
        `${wd} ${date}`,
      ],
      why: usual > 0 && ps.length >= usual * 3 ? `${Math.round(ps.length / usual)}× as many photos as on a usual day` : theme ? "The photos have a clear theme" : "An unusually busy day",
      score: 8 + (theme ? 12 : 0) + Math.min(8, ps.length / Math.max(1, usual) / 2),
    });
  }
  // Days that belong together are one event: a sailing holiday is not five boat trips.
  const outings = [...drafts.filter((d) => d.kind === "daytrip"), ...big].sort((a, b) => a.from - b.from);
  /** Photographed at home: then the days around it are probably separate outings. */
  const wasHome = (ps: Photo[]) => ps.some((p) => p.lat !== null && homes.around(p.day).some((h) => km(h.lat, h.lon, p.lat!, p.lon!) <= 20));
  const together = (a: Draft, b: Draft) => {
    const gap = b.from - a.to;
    if (a.theme && a.theme === b.theme) return gap <= (a.theme.trip ? 2 : 1); // a quiet day in between is fine on a trip
    return gap === 1 && !!(a.theme?.trip || b.theme?.trip) && !wasHome(a.photos) && !wasHome(b.photos);
  };
  const runs: Draft[][] = [];
  for (const d of outings) { const run = runs.at(-1); if (run && together(run.at(-1)!, d)) run.push(d); else runs.push([d]); }
  for (const run of runs) {
    if (run.length < 2) continue;
    const from = run[0]!.from, to = run.at(-1)!.to, ps = between(from, to), when = rangeLabel(from, to);
    const theme = run.map((d) => d.theme).filter((t): t is Theme => !!t).sort((a, b) => run.filter((d) => d.theme === b).length - run.filter((d) => d.theme === a).length)[0]!;
    const place = placeName(ps, homeAt(from)?.country ?? null), who = commonPeople(ps, 0.25);
    const merged: Draft = {
      key: `days:${from}`, kind: theme.trip ? "trip" : "day", icon: theme.icon, from, to, photos: ps,
      titles: [
        `${theme.days ?? theme.label}, ${when}`, ...(theme.trip ? [`${theme.trip}, ${when}`] : []), ...(place ? [`${place}, ${when}`] : []),
        ...(who.length ? [`With ${list(who.slice(0, 3))}, ${when}`] : []),
      ],
      why: `${run.length} days that belong together`, score: Math.max(...run.map((d) => d.score)) + 6 + run.length,
    };
    for (const d of run) for (const l of [drafts, big]) { const i = l.indexOf(d); if (i >= 0) l.splice(i, 1); }
    drafts.push(merged);
  }

  // The dozen that stand out most each year; a list of every busy Tuesday helps nobody.
  const perYear = new Map<number, number>();
  for (const d of big.sort((a, b) => b.score - a.score)) {
    const y = yearOf(d.from), n = perYear.get(y) ?? 0;
    if (n >= 12) continue;
    perYear.set(y, n + 1);
    drafts.push(d);
  }

  // ---- seasons, years, and things that keep coming back
  for (let y = firstYear; y <= lastYear; y++) {
    const [sf, st] = south ? [toDay(y, 12, 1), toDay(y + 1, 3, 1) - 1] : [toDay(y, 6, 1), toDay(y, 8, 31)];
    const summer = between(sf, st);
    if (st <= now && summer.length >= 60) drafts.push({
      key: `summer:${y}`, kind: "season", icon: "☀️", from: sf, to: st, photos: summer, titles: [`Summer ${y}`, `The best of summer ${y}`, `Sunny days ${y}`],
      why: `The highlights of ${south ? "December, January and February" : "June, July and August"}`, score: 25,
    });
    const year = between(toDay(y, 1, 1), toDay(y, 12, 31));
    if (now >= toDay(y, 12, 15) && year.length >= 120) drafts.push({
      key: `year:${y}`, kind: "season", icon: "🗓️", from: toDay(y, 1, 1), to: toDay(y, 12, 31), photos: year, titles: [`${y} in photos`, `The best of ${y}`, `Our ${y}`],
      why: "The year in one album, the best of every month", score: 30,
    });
  }
  if (since === -Infinity) {
    for (const { h, photos: ps, years } of through.values()) if (years.size >= 3) drafts.push({
      key: `through:${h.id}`, kind: "tradition", icon: h.icon, from: ps[0]!.day, to: ps.at(-1)!.day, photos: ps, scattered: true,
      titles: [`${h.name} through the years`, `Every ${h.name}`], why: `${years.size} years of ${h.name}`, score: 26 + years.size,
    });
    const places = new Map<string, typeof trips>();
    for (const t of trips) { const l = places.get(t.place); if (l) l.push(t); else places.set(t.place, [t]); }
    for (const [place, ts] of places) if (ts.length >= 3 && place !== "somewhere new") drafts.push({
      key: `place:${place}`, kind: "tradition", icon: "📍", from: ts[0]!.from, to: ts.at(-1)!.to, photos: ts.flatMap((t) => between(t.from, t.to).filter((p) => p.city || p.country)), scattered: true,
      titles: [`${place} through the years`, `Our days in ${place}`], why: `You keep going back: ${ts.length} trips`, score: 24 + ts.length,
    });
  }

  // ---- compare with what exists, name and rank
  const inAlbums = new Map<string, AlbumInfo[]>();
  for (const a of opts.albums ?? []) for (const id of a.members) { const l = inAlbums.get(id); if (l) l.push(a); else inAlbums.set(id, [a]); }
  const used = new Set<string>();
  const suggestions: Suggestion[] = [];
  const done: DoneEvent[] = [];
  for (const { photos: ps, theme: _, ...d } of drafts.sort((a, b) => a.from - b.from)) {
    // While the scan runs, leave out what may still be missing its beginning.
    if (d.from < since || opts.dismissed?.has(d.key)) continue;
    const overlap = new Map<AlbumInfo, number>();
    for (const p of ps) for (const a of inAlbums.get(p.id) ?? []) overlap.set(a, (overlap.get(a) ?? 0) + 1);
    const best = [...overlap].sort((a, b) => b[1] - a[1])[0];
    const finish = (a: AlbumInfo | null) => {
      if (!d.scattered && d.kind !== "season") done.push({ key: d.key, kind: d.kind, icon: d.icon, title: d.titles[0]!, from: d.from, to: d.to, album: a && { id: a.id, name: a.name } });
    };
    if (opts.made?.has(d.key)) { finish(best?.[0] ?? null); continue; }
    let grow: Suggestion["grow"];
    if (best) {
      const [album, n] = best;
      if (n >= ps.length * 0.85) { finish(album); continue; }
      // An album that is mostly this event and has a good part of it: offer the rest.
      if (d.kind !== "season" && d.kind !== "tradition" && n >= ps.length * 0.3 && n >= album.members.size * 0.6) {
        if (!album.canAdd) { finish(album); continue; }
        grow = { albumId: album.id, albumName: album.name, missing: ps.filter((p) => !album.members.has(p.id)).map((p) => p.id) };
        if (grow.missing.length < 5) { finish(album); continue; }
      }
    }
    const titles = [...new Set(d.titles)];
    const title = titles.find((t) => !used.has(t)) ?? `${titles[0]} (${monthName(monthOf(d.from))})`;
    used.add(title);
    const favs = ps.filter((p) => p.fav).length;
    suggestions.push({
      ...d, title, titles: [title, ...titles.filter((t) => t !== title)], ids: ps.map((p) => p.id), cover: coverOf(ps, 3),
      places: tally(ps, (p) => p.city ?? p.country).filter(([, n]) => n >= ps.length * 0.08).slice(0, 4).map(([c]) => c), people: d.people ?? commonPeople(ps, 0.08).slice(0, 5),
      score: d.score + Math.log2(ps.length) * 2 + Math.min(8, favs), ...(grow ? { grow } : {}),
    });
  }
  const located = photos.reduce((n, p) => n + (p.lat === null ? 0 : 1), 0);
  return { suggestions: suggestions.reverse(), done, home: homeNow, locatedShare: located / photos.length };
}

/** One idea out of several. Close together they become one period, quiet days in between included; else they stay separate dates. */
export function combineIdeas(ideas: Suggestion[], library: Photo[]): Suggestion {
  if (ideas.length === 1) return ideas[0]!;
  const parts = [...ideas].sort((a, b) => a.from - b.from);
  const ids = new Set(parts.flatMap((s) => s.ids)), quiet: [number, number][] = [];
  let to = parts[0]!.to, scattered = parts.some((s) => s.scattered);
  for (const s of parts.slice(1)) {
    if (s.from - to > 4) scattered = true;
    else if (s.from - to > 1) quiet.push([to + 1, s.from - 1]);
    to = Math.max(to, s.to);
  }
  const ps = library.filter((p) => ids.has(p.id) || (!scattered && quiet.some(([a, b]) => p.day >= a && p.day <= b)));
  const from = parts[0]!.from, lead = parts.reduce((a, b) => (b.score > a.score ? b : a));
  const when = scattered && yearOf(from) !== yearOf(to) ? `${yearOf(from)}–${yearOf(to)}` : rangeLabel(from, to);
  // "Boat trip, 6 August 2026" + "Boat trip, 7 August 2026" → "Boat trip, 6–7 August 2026"
  const names = new Set(parts.map((s) => s.title.split(", ")[0]!)), places = tally(ps, (p) => p.city ?? p.country).slice(0, 2).map(([c]) => c);
  const titles = [...new Set([...(names.size === 1 ? [`${[...names][0]}, ${when}`] : []), ...(lead.kind === "trip" ? [lead.title] : []), ...(places.length ? [`${list(places)}, ${when}`] : []), when, ...parts.map((s) => s.title)])];
  const albums = [...new Map(parts.flatMap((s) => (s.grow ? [[s.grow.albumId, s.grow] as const] : []))).values()];
  return {
    ...lead, key: parts.map((s) => s.key).join("|"), title: titles[0]!, titles, from, to, ids: ps.map((p) => p.id), cover: coverOf(ps, 3), places,
    people: [...new Set(parts.flatMap((s) => s.people))], why: `${parts.length} ideas combined`, scattered,
    grow: albums.length === 1 ? albums[0] : undefined,
  };
}

const dedupe = (ps: Photo[]) => [...new Map(ps.map((p) => [p.id, p])).values()];

export function ordinal(n: number): string {
  const t = n % 100;
  return n + (t >= 11 && t <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"));
}

/** A few good pictures from different moments: favourites first, then ones with people. */
export function coverOf(ps: Photo[], n: number): string[] {
  const score = (p: Photo) => (p.fav ? 4 : 0) + Math.min(2, p.people.length) - (p.video ? 2 : 0);
  const out: string[] = [];
  const parts = Math.min(n, ps.length);
  for (let i = 0; i < parts; i++) {
    const part = ps.slice(Math.floor((i * ps.length) / parts), Math.floor(((i + 1) * ps.length) / parts));
    out.push(part.reduce((a, b) => (score(b) > score(a) ? b : a)).id);
  }
  return out;
}

/** In how many different weeks of that year was this spot (give or take 20 km) photographed? */
function weeklyVisits(photos: Photo[]): (p: Photo) => number {
  const cells = new Map<string, Set<number>>();
  for (const p of photos) {
    if (p.lat === null) continue;
    const k = `${yearOf(p.day)}:${cellKey(p.lat, p.lon!)}`;
    let w = cells.get(k); if (!w) cells.set(k, (w = new Set()));
    w.add(Math.floor((p.day + 3) / 7));
  }
  const memo = new Map<string, number>();
  return (p) => {
    const y = yearOf(p.day), c = cellKey(p.lat!, p.lon!), k = `${y}:${c}`;
    let n = memo.get(k);
    if (n === undefined) {
      const weeks = new Set<number>();
      for (const dy of [-10_000, 0, 10_000]) for (const dx of [-1, 0, 1]) cells.get(`${y}:${c + dy + dx}`)?.forEach((w) => weeks.add(w));
      memo.set(k, (n = weeks.size));
    }
    return n;
  };
}

export interface Segment { from: number; to: number; distance: number; photos: Photo[] }
/**
 * Runs of photos away from home. A run ends when two photos in a row are back home, or after days without photos.
 * Places nearby that come back week after week (work, school, grandparents) count as home.
 */
export function awaySegments(photos: Photo[], homes: Homes): Segment[] {
  const out: Segment[] = [];
  const visits = weeklyVisits(photos);
  let start = -1, end = -1, far = 0, homeInARow = 0;
  let strays = new Set<Photo>(), lastLocated: Photo | null = null;
  const close = () => {
    if (start >= 0) {
      // Photos without a location (from a real camera, say) join in if they were taken around the same time.
      const lo = photos[start]!.t - 3 * 3_600_000, hi = photos[end]!.t + 3 * 3_600_000;
      let a = start, b = end;
      while (a > 0 && photos[a - 1]!.lat === null && photos[a - 1]!.t >= lo) a--;
      while (b < photos.length - 1 && photos[b + 1]!.lat === null && photos[b + 1]!.t <= hi) b++;
      const ps = photos.slice(a, b + 1).filter((p) => !strays.has(p));
      const s: Segment = { from: ps[0]!.day, to: ps.at(-1)!.day, distance: far, photos: ps };
      // Photos from home in the middle of a holiday far away are someone else's: nobody goes there and back overnight.
      const prev = out.at(-1), p = photos[start]!, q = lastLocated, near = Math.min(far, prev?.distance ?? 0);
      lastLocated = photos[end]!;
      if (prev && q && s.from - prev.to <= (near >= 500 ? 3 : 1) && near >= 150 && km(p.lat!, p.lon!, q.lat!, q.lon!) < 60) {
        prev.to = s.to; prev.distance = Math.max(prev.distance, far); prev.photos.push(...ps);
      } else out.push(s);
    }
    start = end = -1; far = 0; homeInARow = 0; strays = new Set();
  };
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i]!;
    if (p.lat === null) continue;
    const around = homes.around(p.day);
    if (!around.length) continue;
    const d = Math.min(...around.map((h) => km(h.lat, h.lon, p.lat!, p.lon!)));
    if (d <= 20 || (d < 80 && visits(p) >= 10)) {
      if (start >= 0) { strays.add(p); if (++homeInARow >= 2) close(); }
      continue;
    }
    if (start >= 0 && p.day - photos[end]!.day > 4) close();
    // Back home for one photo and away again on a later day: two outings, not one.
    if (start >= 0 && homeInARow && p.day > photos[end]!.day) close();
    homeInARow = 0;
    if (start < 0) start = i;
    end = i;
    far = Math.max(far, d);
  }
  close();
  return out;
}
