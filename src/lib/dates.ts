/** Calendar maths on "day numbers": whole days since 1970-01-01, always handled in UTC so time zones can't shift them. */
export const DAY = 86_400_000;

export const toDay = (y: number, m: number, d: number): number => Math.floor(Date.UTC(y, m - 1, d) / DAY);
export const dateOf = (day: number): Date => new Date(day * DAY);
export const yearOf = (day: number): number => dateOf(day).getUTCFullYear();
export const monthOf = (day: number): number => dateOf(day).getUTCMonth() + 1;
/** 0 = Sunday … 6 = Saturday */
export const weekday = (day: number): number => (((day + 4) % 7) + 7) % 7;
export const daysInMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const isoDay = (day: number): string => dateOf(day).toISOString().slice(0, 10);

/** Today in the user's own time zone. */
export function today(): number {
  const n = new Date();
  return toDay(n.getFullYear(), n.getMonth() + 1, n.getDate());
}

/** Strict "2024-07-04" → day number, or null. */
export function parseDay(s: string): number | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s);
  if (!m) return null;
  const day = toDay(+m[1]!, +m[2]!, +m[3]!);
  return isoDay(day) === s ? day : null;
}

/** 0 = Sunday, 1 = Monday. From the browser's locale; Monday when it doesn't say. */
export const firstWeekday: number = (() => {
  try {
    const l = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?(): { firstDay: number }; weekInfo?: { firstDay: number } };
    return ((l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 1) % 7;
  } catch { return 1; }
})();

const cache = new Map<string, Intl.DateTimeFormat>();
/** The app is in English, so dates are too; day-month order still follows British style, which reads fine everywhere. */
export function fmt(day: number, opts: Intl.DateTimeFormatOptions): string {
  const k = JSON.stringify(opts);
  let f = cache.get(k);
  if (!f) cache.set(k, (f = new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" })));
  return f.format(dateOf(day));
}
export const monthName = (m: number, style: "long" | "short" = "long"): string => fmt(toDay(2024, m, 1), { month: style });
export const longDay = (day: number): string => fmt(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** "4 July 2024", "4–12 July 2024", "28 June – 3 July 2024", "28 Dec 2024 – 3 Jan 2025" */
export function rangeLabel(from: number, to: number): string {
  const full: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" };
  if (from === to) return fmt(from, full);
  if (yearOf(from) !== yearOf(to)) {
    const s: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
    return `${fmt(from, s)} – ${fmt(to, s)}`;
  }
  if (monthOf(from) !== monthOf(to)) return `${fmt(from, { day: "numeric", month: "long" })} – ${fmt(to, full)}`;
  return `${dateOf(from).getUTCDate()}–${fmt(to, full)}`;
}

/** Monday of an ISO week. */
export function isoWeek(year: number, week: number): number {
  const jan4 = toDay(year, 1, 4);
  return jan4 - ((weekday(jan4) + 6) % 7) + (week - 1) * 7;
}

/** Easter Sunday (Gregorian). */
export function easter(y: number): number {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return toDay(y, Math.floor(n / 31), (n % 31) + 1);
}
