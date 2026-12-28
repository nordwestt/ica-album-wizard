/**
 * Dev-only: ICA's mock Immich with eight years of an invented family's photos, so there are events to find: a move from
 * Aarhus to Copenhagen, trips, day trips, birthdays, holidays, bursts, and a camera that doesn't record locations.
 * It needs the ICA repository checked out next to this one, at a recent `main`.
 *
 *   PORT=2283 node dev/mock-immich-life.ts      # admin@example.com / admin
 *   MOCK_SMART_SEARCH=keyword ...               # smart search returns only keyword matches ("no results" state)
 *   MOCK_SMART_SEARCH=off ...                   # smart search is switched off, as without machine learning
 */
import http from "node:http";
import { createMockImmich, type MockAsset } from "../../immich-community-apps/dev/mock-immich/server.ts";

const DAY = 86_400_000;
let seed = 20261228;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
const uuid = (n: number) => `00000000-0000-4000-9000-${n.toString(16).padStart(12, "0")}`;

type Place = [lat: number, lon: number, city: string, state: string, country: string];
const P = {
  aarhus: [56.157, 10.211, "Aarhus", "Central Jutland", "Denmark"], cph: [55.676, 12.568, "Copenhagen", "Capital Region", "Denmark"],
  roskilde: [55.642, 12.08, "Roskilde", "Zealand", "Denmark"], mon: [54.966, 12.55, "Stege", "Zealand", "Denmark"], elsinore: [56.036, 12.613, "Helsingør", "Capital Region", "Denmark"],
  skagen: [57.721, 10.584, "Skagen", "North Denmark", "Denmark"], billund: [55.735, 9.127, "Billund", "South Denmark", "Denmark"],
  rome: [41.892, 12.511, "Rome", "Lazio", "Italy"], florence: [43.779, 11.246, "Florence", "Tuscany", "Italy"], siena: [43.318, 11.33, "Siena", "Tuscany", "Italy"],
  paris: [48.853, 2.349, "Paris", "Île-de-France", "France"], oslo: [59.913, 10.746, "Oslo", "Oslo", "Norway"], trysil: [61.315, 12.263, "Trysil", "Innlandet", "Norway"],
  berlin: [52.524, 13.411, "Berlin", "Berlin", "Germany"], tokyo: [35.69, 139.692, "Tokyo", "Tokyo", "Japan"], kyoto: [35.011, 135.768, "Kyoto", "Kyoto", "Japan"], malmo: [55.605, 13.0, "Malmö", "Skåne", "Sweden"],
} satisfies Record<string, Place>;
type Where = keyof typeof P;

const PEOPLE = [
  { id: uuid(1), name: "Emma", birthDate: "2017-05-14" }, { id: uuid(2), name: "Noah", birthDate: "2023-06-01" },
  { id: uuid(3), name: "Anna", birthDate: "1986-10-03" }, { id: uuid(4), name: "Lars", birthDate: null }, { id: uuid(5), name: "Grandma Rosa", birthDate: "1954-02-17" }, { id: uuid(6), name: "", birthDate: null },
];
const who = (...names: string[]) => PEOPLE.filter((p) => names.includes(p.name)).map(({ id, name }) => ({ id, name }));
const family = (d: number) => who("Emma", "Anna", "Lars", ...(d > Date.UTC(2023, 5, 1) ? ["Noah"] : []));

const EVERYDAY = ["coffee cup on a wooden table", "cat on a windowsill", "kids drawing at the kitchen table", "red bicycle against a wall", "rainy window", "plate of pasta", "messy desk with laptop", "cat in a box", "park bench in autumn"];
const assets: MockAsset[] = [];
/** `n` photos on one day, from `h` o'clock; about one in eight is a burst of three. */
function shoot(date: number, n: number, where: Where | null, desc: string[], o: { h?: number; people?: { id: string; name: string }[]; share?: number; hours?: number } = {}): void {
  const { h = 9, people = [], share = 0.5, hours = 10 } = o;
  for (let i = 0; i < n; ) {
    const t0 = date + (h + (i / n) * hours) * 3_600_000 + rnd() * 240_000, d = pick(desc), here = people.filter(() => rnd() < share);
    for (let b = rnd() < 0.12 ? 3 : 1; b > 0 && i < n; b--, i++) {
      const iso = new Date(t0 + b * 1200).toISOString(), at = where && P[where], k = assets.length;
      assets.push({
        id: uuid(10_000 + k), type: rnd() < 0.05 ? "VIDEO" : "IMAGE", originalFileName: `IMG_${4000 + k}.jpg`, fileCreatedAt: iso, localDateTime: iso, isFavorite: rnd() < 0.06, thumbhash: null, people: here, _desc: d,
        exifInfo: { description: "", ...(at ? { latitude: at[0] + (rnd() - 0.5) * 0.05, longitude: at[1] + (rnd() - 0.5) * 0.08, city: at[2], state: at[3], country: at[4] } : { city: null, state: null, country: null, latitude: null, longitude: null }) },
      });
    }
  }
}
const D = (s: string) => Date.parse(`${s}T00:00:00Z`);
const trip = (from: string, stops: [Where | null, number][], perDay: number, desc: string[], people?: { id: string; name: string }[]) => {
  let d = D(from);
  for (const [w, days] of stops) for (let i = 0; i < days; i++, d += DAY) shoot(d, Math.round(perDay * (0.5 + rnd())), w, desc, { people: people ?? family(d), share: 0.35 });
};
const END = D("2026-12-28");
const homeOn = (d: number): Where => (d < D("2020-08-01") ? "aarhus" : "cph");
const away: [number, number][] = [];
const T = (from: string, stops: [Where | null, number][], perDay: number, desc: string[]) => { away.push([D(from), D(from) + stops.reduce((s, [, n]) => s + n, 0) * DAY]); trip(from, stops, perDay, desc); };
const CITY = ["old church on a square", "street cafe in the sun", "view over the rooftops", "museum hall", "narrow street", "ice cream in the shade"];
const BEACH = ["people at the beach by the sea", "sand castle at the beach", "waves by the sea", "sunset over the sea"], SKI = ["skiing on a snowy slope", "snowy mountain peak", "cabin in the snow", "ski lift"];
T("2019-07-06", [["skagen", 6]], 22, BEACH); T("2021-07-10", [["skagen", 7]], 26, BEACH); T("2023-07-22", [["skagen", 5]], 20, BEACH); T("2025-07-12", [["skagen", 8]], 28, BEACH);
T("2019-10-11", [["paris", 3]], 40, CITY); T("2022-04-01", [["berlin", 3]], 30, CITY); T("2024-09-06", [["oslo", 3]], 24, CITY);
T("2022-07-03", [["rome", 5], ["florence", 4], ["siena", 3]], 45, CITY); T("2024-02-10", [["trysil", 7]], 25, SKI); T("2025-12-22", [["trysil", 6]], 22, [...SKI, "christmas tree with lights"]);
T("2026-04-02", [["tokyo", 6], [null, 1], ["kyoto", 6]], 60, ["temple garden with cherry blossom", "neon city street at night", "bowl of ramen", "bamboo forest", "train station"]);
T("2026-08-05", [[null, 5]], 26, ["sailing on a boat", "sailing on a boat", "waves by the sea", "harbour with ships"]);
T("2026-07-18", [["florence", 8]], 35, ["vineyard hills at sunset", "swimming pool", "plate of pasta", "old church on a square"]);

for (const y of [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]) {
  const day = (m: number, d: number) => Date.UTC(y, m - 1, d);
  const free = (d: number) => d < END && !away.some(([a, b]) => d >= a && d < b);
  const at = (m: number, d: number, n: number, desc: string[], o: Parameters<typeof shoot>[4] & { where?: Where } = {}) => { if (free(day(m, d))) shoot(day(m, d), n, o.where ?? homeOn(day(m, d)), desc, { people: family(day(m, d)), ...o }); };
  at(5, 14, 26, ["birthday party with a cake and candles", "children opening presents", "balloons in the garden"], { people: who("Emma", "Anna", "Grandma Rosa"), share: 0.7 });
  at(2, 17, 14, ["birthday party with a cake and candles", "people around a table"], { people: who("Grandma Rosa", "Emma"), share: 0.6 });
  if (y >= 2024) at(6, y === 2024 ? 1 : 6, 24, ["birthday party with a cake and candles", "children opening presents"], { people: who("Noah", "Emma"), share: 0.7 });
  for (const d of [23, 24, 25]) at(12, d, d === 24 ? 34 : 12, ["christmas tree with lights", "family dinner at the table", "children opening presents"]);
  at(12, 31, 16, ["fireworks over the river", "people with champagne"], { h: 18, hours: 8 });
  at(10, 31, 12, ["carved pumpkin", "children in costumes"]);
  at(5, 25, 18, ["white cliffs above the sea", "hiking on a trail in nature with backpacks", "green forest trail"], { where: "mon" });
  at(9, 20, 13, ["castle by the water", "harbour with ships"], { where: "elsinore" });
  if (y % 2 === 0) at(8, y === 2026 ? 23 : 9, 40, ["amusement park rides and roller coaster", "toy brick houses"], { where: "billund" });
  if (y === 2021) at(8, 21, 90, ["wedding ceremony with bride and groom", "dancing at a party", "table with flowers"], { h: 12, hours: 14 });
  if (y === 2025) at(6, 27, 45, ["graduation celebration with student cap", "people with champagne"]);
  if (y === 2026) at(12, 19, 38, ["barbecue with friends in the garden", "bonfire at night"], { h: 14 });
  // Ordinary life, and a job in Roskilde
  for (let d = day(1, 1); d < day(12, 31) && d < END; d += DAY) {
    if (!free(d)) continue;
    if (rnd() < 0.4) shoot(d, 1 + Math.floor(rnd() * 5), homeOn(d), EVERYDAY, { people: family(d), share: 0.25 });
    if (y > 2020 && new Date(d).getUTCDay() === 2 && rnd() < 0.5) shoot(d, 2 + Math.floor(rnd() * 8), "roskilde", ["office with whiteboard", "lunch at work"]);
  }
}
// Noah's first year
for (let d = D("2023-06-01"); d < D("2024-05-30"); d += 3 * DAY) shoot(d, 2, "cph", ["baby sleeping in a crib", "baby on a blanket"], { people: who("Noah"), share: 1 });

// `assets` keeps its order; the mock sorts by date itself.
const mock = createMockImmich({ assets });
const admin = mock.users[0]!;
const during = (from: string, to: string) => assets.filter((a) => a.fileCreatedAt >= from && a.fileCreatedAt < to).map((a) => a.id);
const album = (albumName: string, assetIds: string[], createdAt: string, description = "") => mock.albums.push({ id: crypto.randomUUID(), albumName, description, ownerId: admin.id, assetIds, createdAt: `${createdAt}T10:00:00.000Z`, albumUsers: [] });
album("Italian summer", during("2022-07-03", "2022-07-11"), "2022-08-02", "Rome and a bit of Florence");
album("Christmas 2024", during("2024-12-23", "2024-12-27"), "2024-12-28", "Family, tree and far too much food");
album("Oslo", during("2024-09-06", "2024-09-09"), "2024-09-12");

/** People and prettier thumbnails; everything else is upstream's. */
const upstream = mock.server.listeners("request")[0] as http.RequestListener;
const byId = new Map(assets.map((a, i) => [a.id, { a, i }]));
const EMOJI: [RegExp, string][] = [[/birthday|presents|balloon/, "🎂"], [/christmas/, "🎄"], [/wedding|bride/, "💍"], [/ski|snow/, "🏔️"], [/beach|sea|sand/, "🏖️"], [/firework|champagne/, "🎆"], [/pumpkin|costume/, "🎃"], [/church|temple|castle/, "🏛️"], [/cat/, "🐈"], [/baby/, "👶"], [/trail|forest|cliff/, "🌲"], [/pasta|ramen|dinner|cream/, "🍝"], [/roller|toy/, "🎡"], [/city|street|rooftop/, "🌆"], [/student/, "🎓"], [/barbecue|bonfire/, "🔥"], [/vineyard|sunset|pool/, "🌅"]];
const server = http.createServer((req, res) => {
  const path = new URL(req.url ?? "/", "http://mock").pathname.replace(/^\/api/, "");
  const key = mock.keys.find((k) => k.secret === req.headers["x-api-key"]);
  const thumb = /^\/assets\/([^/]+)\/thumbnail$/.exec(path);
  const hit = thumb && byId.get(thumb[1]!);
  if (hit && key?.permissions.includes("asset.view")) {
    const { a, i } = hit, hue = [...a._desc].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7) + (i % 9) * 6, sun = 50 + ((i * 37) % 220);
    res.writeHead(200, { "content-type": "image/svg+xml", "cache-control": "max-age=600" });
    return void res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240" width="960" height="720"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="hsl(${hue},62%,76%)"/><stop offset="1" stop-color="hsl(${hue + 35},55%,56%)"/></linearGradient></defs><rect width="320" height="240" fill="url(#g)"/><circle cx="${sun}" cy="58" r="22" fill="#fff" opacity=".55"/><path d="M0 ${170 + (i % 5) * 6} Q80 ${120 + (i % 7) * 8} 160 175 T320 160 V240 H0Z" fill="hsl(${hue + 80},35%,38%)" opacity=".7"/><text x="160" y="150" font-size="70" text-anchor="middle">${EMOJI.find(([re]) => re.test(a._desc))?.[1] ?? "📷"}</text></svg>`);
  }
  if (process.env.MOCK_SMART_SEARCH === "off" && path === "/search/smart") {
    res.writeHead(400, { "content-type": "application/json" });
    return void res.end(JSON.stringify({ message: "Smart search is not enabled", statusCode: 400 }));
  }
  if (req.method === "GET" && path === "/people" && key) {
    const ok = key.permissions.includes("person.read");
    res.writeHead(ok ? 200 : 403, { "content-type": "application/json" });
    return void res.end(JSON.stringify(ok ? { people: PEOPLE.map((p) => ({ ...p, thumbnailPath: "", isHidden: false })), total: PEOPLE.length, hidden: 0, hasNextPage: false } : { message: "Missing required permission: person.read", statusCode: 403 }));
  }
  upstream(req, res);
});
const port = Number(process.env.PORT ?? 2283);
server.listen(port, () => console.log(`Mock Immich with ${assets.length} photos on http://localhost:${port}  (admin@example.com / admin)`));
