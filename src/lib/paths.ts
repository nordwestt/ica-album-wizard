import { isoDay } from "./dates.ts";
export const ideaPath = (key: string) => `/make/idea/${encodeURIComponent(key)}`;
export const periodPath = (from: number, to: number) => `/make/${isoDay(from)}/${isoDay(to)}`;
