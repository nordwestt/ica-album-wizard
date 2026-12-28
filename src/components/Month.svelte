<script lang="ts" module>
  export interface DayEvent { key: string; title: string; icon: string; color: string; from: number; to: number; done: boolean }
</script>

<script lang="ts">
  import { ctx } from "../lib/app.svelte.ts";
  import { dateOf, daysInMonth, firstWeekday, fmt, longDay, monthName, toDay, today, weekday } from "../lib/dates.ts";
  import { coverOf, type Photo } from "../lib/events.ts";

  let { year, month, days, level, events, from, to, large = false, focusDay, hot = null, ontitle }: {
    year: number; month: number; days: Map<number, Photo[]>;
    /** 0–4: how busy a day with this many photos is. */
    level: (n: number) => number;
    events: Map<number, DayEvent>; from: number | null; to: number | null; large?: boolean;
    /** The one day that Tab reaches; arrow keys move from there. */
    focusDay: number; hot?: DayEvent | null; ontitle?: () => void;
  } = $props();

  const first = $derived(toDay(year, month, 1));
  const blanks = $derived((weekday(first) - firstWeekday + 7) % 7);
  const cells = $derived(Array.from({ length: daysInMonth(year, month) }, (_, i) => first + i));
  const total = $derived(cells.reduce((s, d) => s + (days.get(d)?.length ?? 0), 0));
  const names = Array.from({ length: 7 }, (_, i) => fmt(toDay(2024, 9, 1) + firstWeekday + i, { weekday: "short" })); // 1 Sep 2024 was a Sunday
  const now = today();
  const label = (d: number, n: number, e?: DayEvent) => `${longDay(d)}, ${n ? `${n} photo${n === 1 ? "" : "s"}` : "no photos"}${e ? `, ${e.title}` : ""}`;
</script>

<section class="month" class:large aria-label="{monthName(month)} {year}">
  {#if ontitle}
    <button class="name" type="button" onclick={ontitle} title="Open {monthName(month)} {year}"><b>{monthName(month)}</b><span class="ica-muted">{total ? total.toLocaleString("en") : ""}</span></button>
  {/if}
  <div class="week" aria-hidden="true">{#each names as n (n)}<span>{large ? n : n.slice(0, 1)}</span>{/each}</div>
  <div class="days">
    {#each cells as d, i (d)}
      {@const ps = days.get(d)}
      {@const n = ps?.length ?? 0}
      {@const e = events.get(d)}
      {@const on = from !== null && to !== null && d >= from && d <= to}
      <button type="button" class="day" data-day={d} data-level={level(n)} tabindex={d === focusDay ? 0 : -1} aria-pressed={on}
        class:on class:start={d === from} class:end={d === to} class:today={d === now} class:future={d > now} class:hot={hot !== null && d >= hot.from && d <= hot.to}
        style:grid-column-start={i === 0 ? blanks + 1 : undefined} style:--k={e?.color}
        aria-label={label(d, n, e)} title={label(d, n, e)}>
        {#if large && ps}<img src={ctx().immich.assets.thumbnailUrl(coverOf(ps, 1)[0]!)} alt="" loading="lazy" draggable="false" />{/if}
        <span class="num">{dateOf(d).getUTCDate()}</span>
        {#if large && n}<span class="n">{n}</span>{/if}
        {#if e}<span class="bar" class:done={e.done} class:first={d === e.from} class:last={d === e.to}>{#if large && (d === e.from || dateOf(d).getUTCDate() === 1 || weekday(d) === firstWeekday)}{e.icon} {e.title}{/if}</span>{/if}
      </button>
    {/each}
  </div>
</section>

<style>
  .month { min-width: 0; user-select: none; -webkit-user-select: none; }
  .name { all: unset; display: flex; justify-content: space-between; align-items: baseline; width: 100%; box-sizing: border-box; padding: 2px 4px 6px; cursor: pointer; border-radius: 6px; font-variant-numeric: tabular-nums; }
  .name span { font-size: .8rem; }
  .name:hover b { color: var(--wiz-a); }
  .name:focus-visible { outline: 2px solid var(--wiz-a); }
  .week, .days { display: grid; grid-template-columns: repeat(7, 1fr); }
  .week span { text-align: center; font-size: .7rem; color: var(--ica-muted); padding-bottom: 2px; }
  .days { row-gap: 2px; }
  .day {
    all: unset; box-sizing: border-box; position: relative; aspect-ratio: 1; display: grid; place-items: center; cursor: pointer; font-size: .78rem;
    font-variant-numeric: tabular-nums; border: 1px solid var(--ica-bg); border-radius: 7px; background: var(--heat, transparent); color: var(--ica-muted);
  }
  .day[data-level="1"] { --heat: color-mix(in srgb, var(--wiz-b) 16%, var(--ica-bg)); color: var(--ica-fg); }
  .day[data-level="2"] { --heat: color-mix(in srgb, var(--wiz-b) 34%, var(--ica-bg)); color: var(--ica-fg); }
  .day[data-level="3"] { --heat: color-mix(in srgb, var(--wiz-b) 58%, var(--ica-bg)); color: var(--ica-fg); }
  .day[data-level="4"] { --heat: color-mix(in srgb, var(--wiz-b) 88%, var(--ica-bg)); color: #1f1300; font-weight: 700; }
  .day.future { opacity: .4; }
  .day.today .num { text-decoration: underline 2px; text-underline-offset: 3px; }
  .day:hover { box-shadow: inset 0 0 0 2px var(--wiz-a); }
  .day:focus-visible { outline: 3px solid var(--ica-fg); outline-offset: 1px; z-index: 2; }
  .day.hot { box-shadow: inset 0 0 0 2px var(--k, var(--wiz-a)); }
  .day.on { background: var(--wiz-a); color: #fff; border-radius: 0; border-color: var(--wiz-a); font-weight: 700; }
  .day.start { border-top-left-radius: 9px; border-bottom-left-radius: 9px; }
  .day.end { border-top-right-radius: 9px; border-bottom-right-radius: 9px; }
  .bar { position: absolute; left: -1px; right: -1px; bottom: 1px; height: 3px; background: var(--k); pointer-events: none; }
  .bar.first { left: 3px; border-top-left-radius: 3px; border-bottom-left-radius: 3px; }
  .bar.last { right: 3px; border-top-right-radius: 3px; border-bottom-right-radius: 3px; }
  .bar.done { opacity: .45; }
  .on .bar { background: #fff; }

  .large .days { gap: 6px 0; }
  .large .week span { font-size: .82rem; padding-bottom: 6px; }
  .large .day { aspect-ratio: 1.15; overflow: visible; border-width: 0 3px; border-color: var(--ica-bg); border-radius: 13px; font-size: .95rem; background-clip: padding-box; }
  .large .day img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; border-radius: 9px; pointer-events: none; }
  .large .day:has(img)::after { content: ""; position: absolute; inset: 0; border-radius: 9px; background: linear-gradient(rgb(0 0 0 / .5), transparent 45%); pointer-events: none; }
  .large .num { position: absolute; z-index: 1; top: 6px; left: 9px; font-weight: 700; }
  .large .n { position: absolute; z-index: 1; top: 7px; right: 9px; font-size: .8rem; }
  .large .day:has(img) .num, .large .day:has(img) .n { color: #fff; }
  .large .day.on { border-color: var(--wiz-a); border-width: 3px; border-radius: 0; background-clip: border-box; }
  .large .day.on img { opacity: .75; }
  .large .bar { z-index: 1; height: auto; min-height: 20px; bottom: 5px; left: -3px; right: -3px; padding: 1px 6px; font-size: .74rem; line-height: 18px; font-weight: 700; color: #fff; white-space: nowrap; text-align: left; overflow: hidden; text-overflow: ellipsis; }
  .large .bar.first { left: 4px; } .large .bar.last { right: 4px; }
  .large .bar.done { opacity: 1; background: color-mix(in srgb, var(--k) 50%, #555); }
  .large .on .bar { background: var(--k); }
  @media (max-width: 640px) { .large .n, .large .bar { font-size: 0; } .large .bar { min-height: 5px; padding: 0; } .large .num { top: 2px; left: 4px; font-size: .8rem; } }
</style>
