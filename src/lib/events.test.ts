import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, combineIdeas, findHomes, ordinal, placeName, type Context, type Photo, type Suggestion } from "./events.ts";
import { easter, isoDay, isoWeek, parseDay, rangeLabel, toDay, weekday, DAY } from "./dates.ts";
import { holidaysOf, seasonOf } from "./holidays.ts";
import { hashDistance, highlights, withoutDuplicates } from "./curate.ts";

type Place = Pick<Photo, "lat" | "lon" | "city" | "state" | "country">;
const CPH: Place = { lat: 55.68, lon: 12.57, city: "Copenhagen", state: "Capital Region", country: "Denmark" };
const ROSKILDE: Place = { lat: 55.64, lon: 12.08, city: "Roskilde", state: "Zealand", country: "Denmark" };
const MON: Place = { lat: 54.97, lon: 12.55, city: "Stege", state: "Zealand", country: "Denmark" };
const ROME: Place = { lat: 41.89, lon: 12.51, city: "Rome", state: "Lazio", country: "Italy" };
const FLORENCE: Place = { lat: 43.78, lon: 11.25, city: "Florence", state: "Tuscany", country: "Italy" };
const OSLO: Place = { lat: 59.91, lon: 10.75, city: "Oslo", state: "Oslo", country: "Norway" };
const NOWHERE: Place = { lat: null, lon: null, city: null, state: null, country: null };
let n = 0;
const NOW = toDay(2025, 3, 1);
const shot = (when: string, where: Place = CPH, over: Partial<Photo> = {}): Photo => {
  const t = Date.parse(when + "Z");
  return { id: `p${++n}`, t, day: Math.floor((t - 4 * 3_600_000) / DAY), ...where, people: [], fav: false, video: false, name: "x.jpg", hash: null, ...over };
};
const many = (date: string, count: number, where?: Place, over?: Partial<Photo>) =>
  Array.from({ length: count }, (_, i) => shot(`${date}T${String(9 + Math.floor(i / 6)).padStart(2, "0")}:${String((i % 6) * 10).padStart(2, "0")}:00`, where, over));
/** Two photos every Wednesday at home: ordinary life. */
const life = (from: number, to: number, where = CPH) => {
  const out: Photo[] = [];
  for (let d = from; d <= to; d++) if (weekday(d) === 3) out.push(...many(isoDay(d), 2, where));
  return out;
};
const LIFE = () => life(toDay(2024, 1, 1), toDay(2024, 12, 20));
const run = (ps: Photo[], o: Context = {}) => analyze([...ps].sort((a, b) => a.t - b.t), { now: NOW, ...o });
const of = (s: Suggestion[], kind: string) => s.filter((x) => x.kind === kind);

test("dates", () => {
  assert.equal(isoDay(easter(2024)), "2024-03-31");
  assert.equal(isoDay(easter(2025)), "2025-04-20");
  assert.equal(isoDay(isoWeek(2024, 42)), "2024-10-14");
  assert.equal(isoDay(isoWeek(2021, 1)), "2021-01-04");
  assert.equal(weekday(toDay(2024, 7, 4)), 4);
  assert.equal(parseDay("2024-02-30"), null);
  assert.equal(rangeLabel(toDay(2024, 7, 4), toDay(2024, 7, 12)), "4–12 July 2024");
  assert.equal(rangeLabel(toDay(2024, 6, 28), toDay(2024, 7, 3)), "28 June – 3 July 2024");
  assert.equal(seasonOf(toDay(2024, 12, 24)), "Winter");
  assert.equal(seasonOf(toDay(2024, 12, 24), true), "Summer");
  assert.deepEqual([1, 2, 3, 11, 12, 21, 40].map(ordinal), ["1st", "2nd", "3rd", "11th", "12th", "21st", "40th"]);
});

test("holidays depend on the country and the chosen traditions", () => {
  const on = (y: number, c: string | null, id: string, t?: Parameters<typeof holidaysOf>[2]) => { const h = holidaysOf(y, c, t).find((h) => h.id === id); return h && isoDay(h.from); };
  assert.equal(on(2024, "United States of America", "thanksgiving"), "2024-11-28");
  assert.equal(on(2024, "Denmark", "thanksgiving"), undefined);
  assert.equal(on(2024, "Denmark", "fastelavn"), "2024-02-11");
  assert.equal(on(2024, "Sweden", "midsummer"), "2024-06-21");
  const none = { western: false, jewish: false, muslim: false, lunar: false };
  assert.equal(on(2024, null, "christmas", none), undefined);
  assert.equal(on(2024, null, "lunarnewyear", { ...none, lunar: true }), "2024-02-09");
  assert.equal(on(2024, null, "eidfitr", { ...none, muslim: true }), "2024-04-10");
  assert.equal(on(2024, null, "hanukkah", { ...none, jewish: true }), "2024-12-25");
});

test("home is where most weeks are spent, and moves with you", () => {
  const ps = [...life(toDay(2020, 1, 1), toDay(2021, 12, 31), OSLO), ...life(toDay(2022, 1, 1), toDay(2024, 12, 20)), ...many("2024-07-11", 60, ROME)].sort((a, b) => a.t - b.t);
  const home = findHomes(ps);
  assert.equal(home.at(toDay(2020, 6, 1))!.city, "Oslo");
  assert.equal(home.at(toDay(2024, 7, 10))!.city, "Copenhagen");
  assert.equal(run(ps).suggestions.filter((s) => s.kind === "trip").length, 0, "living in Oslo is not a trip");
});

test("a trip abroad: one suggestion, named after the place, with camera photos that have no location", () => {
  const { suggestions, home } = run([...LIFE(), ...many("2024-07-04", 20, ROME), ...many("2024-07-06", 6, NOWHERE), ...many("2024-07-07", 12, FLORENCE), ...many("2024-07-09", 5, ROME)]);
  assert.equal(home!.city, "Copenhagen");
  const [t, ...rest] = of(suggestions, "trip");
  assert.equal(rest.length, 0);
  assert.equal(t!.title, "Rome 2024");
  assert.equal(t!.ids.length, 43);
  assert.equal(rangeLabel(t!.from, t!.to), "4–9 July 2024");
  assert.match(t!.why, /^5 nights, \d+ km from Copenhagen$/);
});

test("two photos back home split two trips; one stray doesn't", () => {
  const trip = (stray: number) => of(run([...LIFE(), ...many("2024-09-06", 10, OSLO), ...many("2024-09-07", stray, CPH), ...many("2024-09-08", 10, OSLO), ...many("2024-09-09", 10, OSLO)]).suggestions, "trip");
  assert.equal(trip(0).length, 1);
  assert.equal(trip(0)[0]!.from, toDay(2024, 9, 6));
  assert.equal(trip(2)[0]!.from, toDay(2024, 9, 8));
});

test("photos from home during a holiday far away don't split it, and aren't in it", () => {
  const t = of(run([...LIFE(), ...["2024-09-02", "2024-09-05"].flatMap((d) => many(d, 12, ROME)), ...many("2024-09-06", 4, CPH), ...many("2024-09-07", 12, ROME)]).suggestions, "trip");
  assert.equal(t.length, 1);
  assert.equal(t[0]!.ids.length, 36);
});

test("moving house in the middle of a half-year isn't a trip", () => {
  const ps = [...life(toDay(2020, 1, 1), toDay(2020, 8, 20), OSLO), ...life(toDay(2020, 8, 21), toDay(2022, 12, 20)), ...many("2020-08-05", 9, OSLO)];
  assert.equal(of(run(ps).suggestions, "trip").length, 0);
});

test("the way to work doesn't become part of the holiday after it", () => {
  const work = Array.from({ length: 40 }, (_, i) => many(isoDay(toDay(2024, 1, 2) + i * 7), 4, ROSKILDE)).flat(); // Tuesdays
  const t = of(run([...LIFE(), ...work, ...["2024-07-06", "2024-07-08"].flatMap((d) => many(d, 12, ROME))]).suggestions, "trip");
  assert.equal(rangeLabel(t[0]!.from, t[0]!.to), "6–8 July 2024");
});

test("weekends and holidays away get fitting names", () => {
  const w = of(run([...LIFE(), ...many("2024-09-06", 6, OSLO), ...many("2024-09-07", 10, OSLO), ...many("2024-09-08", 6, OSLO)]).suggestions, "trip")[0]!;
  assert.equal(w.title, "Weekend in Oslo, September 2024");
  const { suggestions } = run([...LIFE(), ...["2024-12-22", "2024-12-24", "2024-12-25", "2024-12-27"].flatMap((d) => many(d, 8, OSLO))]);
  assert.equal(of(suggestions, "trip")[0]!.title, "Christmas in Oslo 2024");
  assert.equal(of(suggestions, "holiday").length, 0, "the trip already covers Christmas");
});

test("day trips, but not to places visited all the time", () => {
  const out = of(run([...LIFE(), ...many("2024-05-11", 14, MON)]).suggestions, "daytrip");
  assert.equal(out.length, 1);
  assert.equal(out[0]!.title, "Day trip to Stege, 11 May 2024");
  const fridays = Array.from({ length: 20 }, (_, i) => many(isoDay(toDay(2024, 1, 5) + i * 14), 9, ROSKILDE)).flat();
  assert.equal(of(run([...LIFE(), ...fridays]).suggestions, "daytrip").length, 0);
});

test("holidays at home; New Year's Eve runs past midnight", () => {
  const { suggestions } = run([...LIFE(), ...many("2024-12-24", 20), ...many("2024-12-31", 8), shot("2025-01-01T00:20:00"), shot("2025-01-01T02:00:00")]);
  const h = of(suggestions, "holiday");
  assert.deepEqual(h.map((x) => x.title), ["New Year's Eve 2024", "Christmas 2024"]);
  assert.equal(h[0]!.ids.length, 10);
});

const EMMA = { id: "emma", name: "Emma", birth: { y: 2017, m: 5, d: 14 } };
test("birthdays: on the day, or the party on a weekend nearby", () => {
  const on = of(run([...LIFE(), ...many("2024-05-14", 10, CPH, { people: ["emma"] })], { people: [EMMA] }).suggestions, "birthday");
  assert.equal(on[0]!.title, "Emma turns 7");
  assert.ok(on[0]!.titles.includes("Emma's 7th birthday"));
  const party = of(run([...LIFE(), ...many("2024-05-18", 16, CPH, { people: ["emma"] })], { people: [EMMA] }).suggestions, "birthday");
  assert.equal(party[0]!.from, toDay(2024, 5, 18));
  assert.match(party[0]!.why, /party/);
  // A weekday party that looks like one beats a day out on the weekend.
  const cake = many("2024-05-16", 14, CPH, { people: ["emma"] });
  const both = of(run([...LIFE(), ...cake, ...many("2024-05-18", 20, MON, { people: ["emma"] })], { people: [EMMA], themes: new Map([["birthday", new Set(cake.map((p) => p.id))]]) }).suggestions, "birthday");
  assert.equal(both[0]!.from, toDay(2024, 5, 16));
  assert.equal(of(run([...LIFE(), ...many("2024-05-14", 10)], { people: [EMMA] }).suggestions, "birthday").length, 0, "she isn't in the photos");
});

test("a baby's first year has only photos of the baby", () => {
  const baby = { id: "b", name: "Noah", birth: { y: 2023, m: 6, d: 1 } };
  const ps = Array.from({ length: 40 }, (_, i) => shot(`${isoDay(toDay(2023, 6, 2) + i * 8)}T10:00:00`, CPH, { people: ["b"] }));
  const s = run([...life(toDay(2023, 1, 1), toDay(2024, 12, 1)), ...ps], { people: [baby] }).suggestions.find((s) => s.key === "firstyear:b")!;
  assert.equal(s.title, "Noah's first year");
  assert.equal(s.ids.length, 40);
});

test("big days stand out, and smart search names them", () => {
  const day = many("2024-04-20", 30);
  const plain = of(run([...LIFE(), ...day]).suggestions, "day");
  assert.equal(plain.length, 1);
  assert.equal(plain[0]!.title, "Saturday in Copenhagen, 20 April 2024");
  const themes = new Map([["wedding", new Set(day.slice(0, 12).map((p) => p.id))], ["zoo", new Set([day[0]!.id])]]);
  assert.equal(of(run([...LIFE(), ...day], { themes }).suggestions, "day")[0]!.title, "Wedding, 20 April 2024");
});

const SEA: Place = { lat: 55.68, lon: 13.02, city: "Copenhagen", state: null, country: "Denmark" }; // ~28 km out
test("days that belong together are one event", () => {
  const days = ["2024-08-06", "2024-08-08", "2024-08-09"]; // Tue, Thu, Fri; the 7th is an ordinary Wednesday
  const at = (where: Place, ds = days, theme = "boat") => {
    const shots = ds.map((d) => many(d, 20, where));
    return run([...LIFE(), ...shots.flat()], { themes: new Map([[theme, new Set(shots.flatMap((s) => s.slice(0, 8).map((p) => p.id)))]]) }).suggestions.filter((s) => ["trip", "daytrip", "day"].includes(s.kind));
  };
  const lost = at(NOWHERE);
  assert.deepEqual(lost.map((s) => [s.title, s.kind, s.ids.length]), [["Boat trip, 6–9 August 2024", "trip", 62]]);
  assert.equal(at(SEA, ["2024-08-08", "2024-08-09", "2024-08-10"]).length, 1, "nights away near home are a trip too");
  assert.equal(at(NOWHERE, ["2024-08-06", "2024-08-16"]).length, 2, "ten days apart are two trips");
  assert.equal(at(CPH, ["2024-08-09", "2024-08-10"], "none").length, 2, "busy days at home without anything in common");
});

test("a day at sea that looks like something else still belongs to the trip", () => {
  const boat = many("2024-08-08", 20, NOWHERE), other = many("2024-08-09", 20, NOWHERE);
  const s = of(run([...LIFE(), ...boat, ...other], { themes: new Map([["boat", new Set(boat.map((p) => p.id))]]) }).suggestions, "trip");
  assert.equal(s.length, 1);
  assert.equal(s[0]!.ids.length, 40);
});

test("combining ideas by hand", () => {
  const ps = [...LIFE(), ...many("2024-08-05", 30, NOWHERE), ...many("2024-08-08", 30, NOWHERE), ...many("2024-11-15", 30, NOWHERE)].sort((a, b) => a.t - b.t);
  const s = of(run(ps).suggestions, "day");
  assert.equal(s.length, 3);
  const near = combineIdeas(s.filter((x) => x.from < toDay(2024, 9, 1)), ps);
  assert.equal(near.ids.length, 62, "the quiet day in between comes along");
  assert.ok(near.titles.includes("5–8 August 2024"));
  assert.equal(near.scattered, false);
  const far = combineIdeas(s, ps);
  assert.deepEqual([far.scattered, far.ids.length, far.key.split("|").length], [true, 90, 3]);
});

test("traditions need three years", () => {
  const xmas = (ys: number[]) => run([...life(toDay(2021, 1, 1), toDay(2024, 12, 20)), ...ys.flatMap((y) => many(`${y}-12-24`, 8))]).suggestions.find((s) => s.key === "through:christmas");
  assert.equal(xmas([2023, 2024]), undefined);
  assert.equal(xmas([2022, 2023, 2024])!.scattered, true);
});

test("existing albums: covered events disappear, incomplete albums are offered the rest", () => {
  const trip = ["2024-07-05", "2024-07-07", "2024-07-09"].flatMap((d) => many(d, 20, ROME));
  const album = (k: number, extra: string[] = [], canAdd = true) => [{ id: "a", name: "Italia", members: new Set([...trip.slice(0, k).map((p) => p.id), ...extra]), canAdd }];
  const find = (o: Context) => of(run([...LIFE(), ...trip], o).suggestions, "trip")[0];
  assert.equal(find({ albums: album(58) }), undefined);
  assert.equal(run([...LIFE(), ...trip], { albums: album(58) }).done[0]!.album!.name, "Italia");
  assert.deepEqual([find({ albums: album(30) })!.grow!.albumId, find({ albums: album(30) })!.grow!.missing.length], ["a", 30]);
  assert.equal(find({ albums: album(30, [], false) }), undefined, "a shared album you can't add to");
  assert.equal(find({ albums: album(30, Array.from({ length: 200 }, (_, i) => `other${i}`)) })!.grow, undefined, "a big mixed album isn't this trip's album");
  const key = find({})!.key;
  assert.equal(find({ dismissed: new Set([key]) }), undefined);
  assert.equal(find({ made: new Set([key]) }), undefined);
});

test("while scanning, unfinished events wait", () => {
  const ps = [...LIFE(), ...many("2024-07-05", 20, ROME), ...many("2024-07-09", 20, ROME)];
  assert.equal(of(run(ps, { since: toDay(2024, 7, 7) }).suggestions, "trip").length, 0);
});

test("no locations, no people, no photos: no crash", () => {
  assert.deepEqual(run([]).suggestions, []);
  const r = run(many("2024-12-24", 20, NOWHERE));
  assert.equal(r.home, null);
  assert.equal(r.locatedShare, 0);
  assert.equal(of(r.suggestions, "holiday").length, 1);
});

test("place names", () => {
  const ps = (...xs: [Place, number][]) => xs.flatMap(([p, k]) => many("2024-07-05", k, p));
  assert.equal(placeName(ps([ROME, 5], [FLORENCE, 5]), "Denmark"), "Rome & Florence");
  assert.equal(placeName(ps([CPH, 5], [ROME, 20]), "Denmark"), "Rome");
  assert.equal(placeName(ps([OSLO, 10], [ROME, 10]), "Denmark"), "Norway & Italy");
  assert.equal(placeName(ps([NOWHERE, 5]), "Denmark"), null);
});

test("near-duplicates and highlights", () => {
  const burst = ["10:00:00", "10:00:01", "10:00:02", "10:05:00"].map((t) => shot(`2024-07-05T${t}`));
  assert.equal(withoutDuplicates(burst).length, 2);
  burst[1]!.fav = burst[2]!.fav = true;
  assert.deepEqual(withoutDuplicates(burst).map((p) => p.id), [burst[1]!.id, burst[2]!.id, burst[3]!.id], "every favourite stays");
  const hash = (b: number[]) => btoa(String.fromCharCode(...b));
  const a = hash([1, 2, 3, 4, 5, 0x11, 0x22, 0x33]), b = hash([1, 2, 3, 4, 5, 0x11, 0x23, 0x33]), c = hash([1, 2, 3, 4, 5, 0xff, 0x00, 0xff]);
  assert.ok(hashDistance(a, b) < 1 && hashDistance(a, c) > 5 && hashDistance(a, null) === Infinity);
  const alike = [shot("2024-07-05T10:00:00", CPH, { hash: a }), shot("2024-07-05T10:00:30", CPH, { hash: b }), shot("2024-07-05T10:00:50", CPH, { hash: c })];
  assert.equal(withoutDuplicates(alike).length, 2);
  const trip = [...many("2024-07-05", 60), ...many("2024-07-06", 3), ...many("2024-07-07", 40)];
  const best = highlights(trip, 20);
  assert.equal(best.length, 20);
  assert.equal(new Set(best.map((p) => p.day)).size, 3, "every day is represented");
  assert.deepEqual(best.map((p) => p.t), best.map((p) => p.t).sort((x, y) => x - y));
});

test("50,000 photos in a few seconds", () => {
  const ps: Photo[] = [];
  for (let d = toDay(2010, 1, 1); ps.length < 50_000; d++) ps.push(...many(isoDay(d), 9, d % 40 < 5 ? ROME : CPH));
  const t = performance.now();
  run(ps);
  assert.ok(performance.now() - t < 3000);
});
