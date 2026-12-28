/** Picks which photos of an event belong in the album: everything, everything minus near-duplicates, or the highlights. */
import type { Photo } from "./events.ts";

export type PickMode = "all" | "tidy" | "best";

/**
 * How different two thumbhashes look: 0 (identical) … 15. A thumbhash is a tiny frequency summary of the picture;
 * after a 5-byte header come 4-bit coefficients, so comparing them compares the pictures' rough layout.
 */
export function hashDistance(a: string | null, b: string | null): number {
  if (!a || !b) return Infinity;
  let x: string, y: string;
  try { x = atob(a); y = atob(b); } catch { return Infinity; }
  if (x.length !== y.length || x.length < 8) return Infinity;
  let sum = 0;
  for (let i = 5; i < x.length; i++) {
    const p = x.charCodeAt(i), q = y.charCodeAt(i);
    sum += Math.abs((p & 15) - (q & 15)) + Math.abs((p >> 4) - (q >> 4));
  }
  return sum / ((x.length - 5) * 2);
}

const quality = (p: Photo) => (p.fav ? 5 : 0) + Math.min(p.people.length, 3) * 0.6 - (p.video ? 0.8 : 0);

/** One photo per burst: shots seconds apart, or within a minute and alike. Every favourite stays. Needs time order. */
export function withoutDuplicates(photos: Photo[]): Photo[] {
  const out: Photo[] = [];
  let group: Photo[] = [];
  const flush = () => {
    if (!group.length) return;
    const favs = group.filter((p) => p.fav);
    if (favs.length) out.push(...favs);
    else out.push(group.reduce((best, p) => (quality(p) > quality(best) ? p : best)));
    group = [];
  };
  for (const p of photos) {
    const last = group.at(-1);
    const gap = last ? p.t - last.t : Infinity;
    // A burst can't chain on forever: compare with its first shot too.
    const same = last && !p.video && !last.video && p.t - group[0]!.t < 90_000 && (gap <= 3000 || (gap <= 60_000 && hashDistance(last.hash, p.hash) < 1.3));
    if (!same) flush();
    group.push(p);
  }
  flush();
  return out;
}

/** About `n` photos that tell the whole story: every day gets a share, spread over the day, favourites first. */
export function highlights(photos: Photo[], n: number): Photo[] {
  const pool = withoutDuplicates(photos);
  if (pool.length <= n) return pool;
  const days = new Map<number, Photo[]>();
  for (const p of pool) { const d = days.get(p.day); if (d) d.push(p); else days.set(p.day, [p]); }
  // Busy days get more, but a day with 200 photos doesn't drown one with 10; favourites count extra.
  const list = [...days.values()].map((ps) => ({ ps, weight: Math.sqrt(ps.length) + ps.filter((p) => p.fav).length, take: 0 }));
  for (let left = n; left > 0; left--) {
    let best: (typeof list)[number] | null = null;
    for (const d of list) if (d.take < d.ps.length && (!best || d.weight / (d.take + 1) > best.weight / (best.take + 1))) best = d;
    if (!best) break;
    best.take++;
  }
  const out: Photo[] = [];
  for (const { ps, take } of list) {
    for (let i = 0; i < take; i++) {
      const slot = ps.slice(Math.floor((i * ps.length) / take), Math.floor(((i + 1) * ps.length) / take));
      out.push(slot.reduce((a, b) => (quality(b) > quality(a) ? b : a)));
    }
  }
  return out;
}

export const suggestedCount = (total: number) => Math.min(total, Math.max(20, Math.round(Math.min(150, Math.sqrt(total) * 5) / 10) * 10));
