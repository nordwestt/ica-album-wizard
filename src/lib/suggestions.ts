export type Mode = "silly" | "nice";

export const SUGGESTIONS: Record<Mode, string[]> = {
  silly: [
    "cat in a box", "messy kitchen", "dog wearing sunglasses", "people sleeping on a sofa", "cat on a keyboard",
    "baby covered in food", "funny faces", "dog with a huge stick", "pets in costumes", "mountain of laundry",
    "cake disaster", "someone photobombing", "weird hats", "cat in a laundry basket", "messy desk",
    "kid with a cardboard box", "dog in the bathtub", "goofy selfie", "chaos at the dinner table", "cat stuck somewhere",
  ],
  nice: [
    "lake reflections", "golden hour", "misty mountains", "sunset over the sea", "autumn leaves", "starry night sky",
    "cozy candlelight", "flowers in bloom", "city lights at night", "foggy forest", "snowy mountain peak",
    "waves on the beach", "hot air balloons", "rainy window", "wooden pier at dawn", "fields of lavender",
    "family dinner by candlelight", "sunlight through trees", "calm harbour", "first snow",
  ],
};

export const MODE_COPY: Record<Mode, { label: string; emoji: string; placeholder: string; empty: string; cta: string; tagline: string }> = {
  silly: {
    label: "Silly", emoji: "🤪", cta: "Conjure album",
    placeholder: "What chaos are we hunting for?",
    empty: "Not a single shenanigan found. Try another spell!",
    tagline: "Round up the chaos, the cats and the crimes against cooking.",
  },
  nice: {
    label: "Nice", emoji: "🌸", cta: "Create album",
    placeholder: "What beautiful moments are we looking for?",
    empty: "Nothing matched that one. Try another idea.",
    tagline: "Gather the calm, the light and the quietly lovely.",
  },
};

export function shuffle<T>(xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const title = (s: string) => s.split(" ").map((w, i) => (i > 0 && /^(a|an|the|in|on|of|at|by|with|and|to)$/.test(w) ? w : cap(w))).join(" ");

const SILLY_NAMES = [
  (q: string) => `${title(q)}: A Documentary`,
  (q: string) => `The Great ${title(q)} Chronicles`,
  (q: string) => `${title(q)} (Unhinged Edition)`,
  (q: string) => `Exhibit A: ${title(q)}`,
  (q: string) => `${title(q)}, Vol. ${Math.floor(Math.random() * 9) + 2}`,
  (q: string) => `Certified ${title(q)} Moments`,
  (q: string) => `${title(q)}?! ${pick(["😹", "🙈", "🤡", "🫠", "🦆"])}`,
];
const NICE_NAMES = [
  (q: string) => title(q),
  (q: string) => `Moments of ${title(q)}`,
  (q: string) => `A Little ${title(q)}`,
  (q: string) => `${title(q)} ✨`,
  (q: string) => `${title(q)} Collection`,
  (q: string) => `Quiet ${title(q)}`,
];

/** A fun album name from the searches used so far. */
export function albumName(mode: Mode, queries: string[]): string {
  const qs = queries.filter(Boolean);
  if (!qs.length) return mode === "silly" ? "Mysterious Shenanigans" : "Lovely Little Things";
  const q = qs.length === 1 ? qs[0]! : `${qs[0]} & ${qs.length === 2 ? qs[1] : "friends"}`;
  return pick(mode === "silly" ? SILLY_NAMES : NICE_NAMES)(q);
}

export function albumDescription(mode: Mode, queries: string[]): string {
  const spell = queries.map((q) => `“${q}”`).join(", ");
  return mode === "silly" ? `Conjured by Album Wizard 🪄 from ${spell}` : `Gathered by Album Wizard from ${spell}`;
}
