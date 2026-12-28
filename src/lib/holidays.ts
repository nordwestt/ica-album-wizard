/** Which holidays fall when. National days and school breaks follow the country the photos say you live in. */
import { DAY, dateOf, easter, isoWeek, toDay, weekday } from "./dates.ts";

export interface Holiday {
  id: string; name: string; icon: string; from: number; to: number;
  /** Fewest photos worth an album. */
  min: number;
  /** Big enough to name a trip after ("Christmas in Oslo") and to collect over the years. */
  major?: boolean;
}
export interface Traditions { western: boolean; jewish: boolean; muslim: boolean; lunar: boolean }
export const DEFAULT_TRADITIONS: Traditions = { western: true, jewish: false, muslim: false, lunar: false };

const nthWeekday = (y: number, m: number, wd: number, n: number) => {
  const first = toDay(y, m, 1);
  return first + ((wd - weekday(first) + 7) % 7) + (n - 1) * 7;
};
const firstOnOrAfter = (day: number, wd: number) => day + ((wd - weekday(day) + 7) % 7);

type Maker = (y: number) => Omit<Holiday, "min"> & { min?: number };
const on = (id: string, name: string, icon: string, m: number, d: number): Maker => (y) => ({ id, name, icon, from: toDay(y, m, d), to: toDay(y, m, d) });

const BY_COUNTRY: [RegExp, Maker[]][] = [
  [/^denmark$/i, [
    (y) => ({ id: "fastelavn", name: "Fastelavn", icon: "🐱", from: easter(y) - 49, to: easter(y) - 48 }),
    on("sankthans", "Sankt Hans", "🔥", 6, 23),
    (y) => ({ id: "winterbreak", name: "Winter break", icon: "❄️", from: isoWeek(y, 7) - 2, to: isoWeek(y, 7) + 6, min: 15 }),
    (y) => ({ id: "autumnbreak", name: "Autumn break", icon: "🍂", from: isoWeek(y, 42) - 2, to: isoWeek(y, 42) + 6, min: 15 }),
  ]],
  [/^norway$/i, [on("may17", "17 May", "🇳🇴", 5, 17), on("sankthans", "Sankthansaften", "🔥", 6, 23)]],
  [/^sweden$/i, [
    (y) => { const d = firstOnOrAfter(toDay(y, 6, 19), 5); return { id: "midsummer", name: "Midsummer", icon: "🌼", from: d, to: d + 1 }; },
    on("lucia", "Lucia", "🕯️", 12, 13),
  ]],
  [/^finland$/i, [(y) => { const d = firstOnOrAfter(toDay(y, 6, 20), 6); return { id: "midsummer", name: "Juhannus", icon: "🔥", from: d - 1, to: d }; }]],
  [/^(united states|usa)/i, [
    on("july4", "Fourth of July", "🎆", 7, 4),
    (y) => { const d = nthWeekday(y, 11, 4, 4); return { id: "thanksgiving", name: "Thanksgiving", icon: "🦃", from: d, to: d + 3, major: true }; },
  ]],
  [/^canada$/i, [
    on("canadaday", "Canada Day", "🍁", 7, 1),
    (y) => { const d = nthWeekday(y, 10, 1, 2); return { id: "thanksgiving", name: "Thanksgiving", icon: "🦃", from: d - 2, to: d, major: true }; },
  ]],
  [/^united kingdom/i, [on("bonfire", "Bonfire Night", "🎆", 11, 5)]],
  [/^france$/i, [on("bastille", "Bastille Day", "🎆", 7, 14)]],
  [/^(the )?netherlands$/i, [(y) => { const d = toDay(y, 4, 27) - (weekday(toDay(y, 4, 27)) === 0 ? 1 : 0); return { id: "kingsday", name: "King's Day", icon: "👑", from: d, to: d }; }, on("sinterklaas", "Sinterklaas", "🎁", 12, 5)]],
];

/** Holidays of other calendars, found by asking the browser what each day is called in that calendar. */
const lunarCache = new Map<string, Holiday[]>();
function inCalendar(year: number, calendar: string, match: (month: string, day: number, d: number) => Holiday | null): Holiday[] {
  const k = `${calendar}:${year}`;
  const hit = lunarCache.get(k);
  if (hit) return hit;
  const out: Holiday[] = [];
  try {
    const f = new Intl.DateTimeFormat(`en-u-ca-${calendar}`, { month: calendar === "hebrew" ? "long" : "numeric", day: "numeric", timeZone: "UTC" });
    for (let d = toDay(year, 1, 1); d <= toDay(year, 12, 31); d++) {
      const parts = f.formatToParts(new Date(d * DAY));
      const h = match(parts.find((p) => p.type === "month")?.value ?? "", Number(parts.find((p) => p.type === "day")?.value), d);
      if (h) out.push(h);
    }
  } catch { /* this browser doesn't know the calendar */ }
  lunarCache.set(k, out);
  return out;
}

/** Every holiday that starts in `year`. */
export function holidaysOf(year: number, country: string | null, traditions: Traditions = DEFAULT_TRADITIONS): Holiday[] {
  const out: Holiday[] = [];
  const add = (h: ReturnType<Maker>) => out.push({ min: 6, ...h });
  if (traditions.western) {
    add({ id: "christmas", name: "Christmas", icon: "🎄", from: toDay(year, 12, 23), to: toDay(year, 12, 26), major: true });
    add({ id: "easter", name: "Easter", icon: "🐣", from: easter(year) - 3, to: easter(year) + 1, major: true });
    add({ id: "halloween", name: "Halloween", icon: "🎃", from: toDay(year, 10, 31), to: toDay(year, 10, 31) });
  }
  // After Christmas: a trip over both is a Christmas trip.
  add({ id: "newyear", name: "New Year's Eve", icon: "🎆", from: toDay(year, 12, 31), to: toDay(year, 12, 31), major: true });
  for (const [re, makers] of BY_COUNTRY) if (country && re.test(country)) makers.forEach((m) => add(m(year)));
  if (traditions.jewish) out.push(...inCalendar(year, "hebrew", (m, d, day) =>
    m === "Kislev" && d === 25 ? { id: "hanukkah", name: "Hanukkah", icon: "🕎", from: day - 1, to: day + 7, min: 6, major: true }
    : m === "Nisan" && d === 15 ? { id: "passover", name: "Passover", icon: "🍷", from: day - 1, to: day + 7, min: 6, major: true }
    : m === "Tishri" && d === 1 ? { id: "roshhashanah", name: "Rosh Hashanah", icon: "🍎", from: day - 1, to: day + 1, min: 6 } : null));
  if (traditions.muslim) out.push(...inCalendar(year, "islamic-umalqura", (m, d, day) =>
    m === "10" && d === 1 ? { id: "eidfitr", name: "Eid al-Fitr", icon: "🌙", from: day, to: day + 2, min: 6, major: true }
    : m === "12" && d === 10 ? { id: "eidadha", name: "Eid al-Adha", icon: "🌙", from: day, to: day + 3, min: 6, major: true } : null));
  if (traditions.lunar) out.push(...inCalendar(year, "chinese", (m, d, day) =>
    m === "1" && d === 1 ? { id: "lunarnewyear", name: "Lunar New Year", icon: "🧧", from: day - 1, to: day + 2, min: 6, major: true }
    : m === "8" && d === 15 ? { id: "midautumn", name: "Mid-Autumn Festival", icon: "🥮", from: day, to: day, min: 6 } : null));
  return out;
}

export type Season = "Spring" | "Summer" | "Autumn" | "Winter";
export function seasonOf(day: number, south = false): Season {
  const q = Math.floor(((dateOf(day).getUTCMonth() + 1) % 12) / 3); // Dec–Feb = 0
  return (["Winter", "Spring", "Summer", "Autumn"] as const)[(q + (south ? 2 : 0)) % 4]!;
}
