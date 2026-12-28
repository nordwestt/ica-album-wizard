import type { AppContext } from "@immich-community-apps/sdk";
import type { Mode } from "./suggestions.ts";

export type Settings = { defaultMode: "remember" | Mode; pageSize: number; confetti: boolean; readScenes: boolean; holidaysWestern: boolean; holidaysJewish: boolean; holidaysMuslim: boolean; holidaysLunar: boolean };

let current: AppContext | null = null;
export const setCtx = (c: AppContext) => (current = c);
/** The SDK context. Set once in main.ts before the UI mounts. */
export function ctx(): AppContext {
  if (!current) throw new Error("Not connected");
  return current;
}

export const settings = () => ctx().settings.get<Settings>();

export const navigate = (path: string, opts?: { replace?: boolean }) => ctx().router.navigate(path, opts);

/** The wizard's mood. Shared so the gallery header and the wizard agree. */
export const mood = $state<{ mode: Mode }>({ mode: "silly" });

export async function initMood(): Promise<void> {
  const s = settings();
  if (s.defaultMode === "silly" || s.defaultMode === "nice") mood.mode = s.defaultMode;
  else mood.mode = (await ctx().storage.get<Mode>("mode")) ?? "silly";
}

export function setMood(m: Mode): void {
  mood.mode = m;
  void ctx().storage.set("mode", m);
}
