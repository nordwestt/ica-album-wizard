/** What the user was looking at, kept while they step into an album and back. */
import type { Kind } from "./events.ts";

export const filters = $state<{ kind: Kind | null; year: number | null; text: string }>({ kind: null, year: null, text: "" });

/** The calendar's selection. `open` means a first day was clicked and the next click sets the last one. */
export const range = $state<{ from: number | null; to: number | null; open: boolean }>({ from: null, to: null, open: false });
export function select(from: number, to: number, open = false): void {
  Object.assign(range, { from: Math.min(from, to), to: Math.max(from, to), open });
}
export const clearRange = () => Object.assign(range, { from: null, to: null, open: false });
