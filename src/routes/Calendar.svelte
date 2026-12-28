<script lang="ts">
  import { ctx, navigate } from "../lib/app.svelte.ts";
  import { daysInMonth, fmt, isoDay, monthName, monthOf, parseDay, rangeLabel, toDay, today, weekday, yearOf } from "../lib/dates.ts";
  import { KINDS, coverOf, tally, type Photo } from "../lib/events.ts";
  import { analysis, isRead, library, personName, photosByDay } from "../lib/library.svelte.ts";
  import { ideaPath, periodPath } from "../lib/paths.ts";
  import { clearRange, range, select } from "../lib/view.svelte.ts";
  import Month, { type DayEvent } from "../components/Month.svelte";
  import ScanStatus from "../components/ScanStatus.svelte";

  let { year: yearParam, month }: { year?: number; month?: number } = $props();
  const now = today();
  const days = $derived(photosByDay());

  // ---- years
  const perYear = $derived.by(() => {
    const m = new Map<number, number>();
    for (const [d, ps] of days) m.set(yearOf(d), (m.get(yearOf(d)) ?? 0) + ps.length);
    return m;
  });
  const year = $derived(yearParam ?? (range.from !== null ? yearOf(range.from) : (perYear.size ? Math.max(...perYear.keys()) : yearOf(now))));
  // No gaps, but no hundred empty years either when one scanned photo is dated 1901.
  const years = $derived.by(() => {
    const ys = [...new Set([...perYear.keys(), year])].sort((a, b) => a - b);
    const out: number[] = [];
    for (const y of ys) { const last = out.at(-1); if (last !== undefined && y - last <= 5) for (let g = last + 1; g < y; g++) out.push(g); out.push(y); }
    return out;
  });
  const most = $derived(Math.max(1, ...perYear.values()));
  let strip = $state<HTMLElement>();
  $effect(() => { void years; const el = strip?.querySelector<HTMLElement>(`[data-year="${year}"]`); if (el && strip) strip.scrollLeft = el.offsetLeft - strip.clientWidth / 2 + el.offsetWidth / 2; });

  const go = (y: number, m?: number) => navigate(m ? `/calendar/${y}/${m}` : `/calendar/${y}`);
  const step = (by: number) => {
    if (!month) return go(year + by);
    const i = year * 12 + month - 1 + by;
    go(Math.floor(i / 12), (i % 12) + 1);
  };

  // ---- how busy: steps that split this library's own days evenly
  const steps = $derived.by(() => {
    const ns = [...days.values()].map((d) => d.length).sort((a, b) => a - b);
    const q = (f: number) => ns[Math.floor(ns.length * f)] ?? 0;
    return [q(0.45), q(0.75), q(0.93)] as const;
  });
  const level = (n: number) => (n === 0 ? 0 : n <= steps[0] ? 1 : n <= steps[1] ? 2 : n <= steps[2] ? 3 : 4);

  // ---- events
  const events = $derived<DayEvent[]>([
    ...analysis().suggestions.filter((s) => !s.scattered && s.kind !== "season").map((s) => ({ key: s.key, title: s.title, icon: s.icon, color: KINDS[s.kind].color, from: s.from, to: s.to, done: false })),
    ...analysis().done.map((s) => ({ key: s.key, title: s.album?.name ?? s.title, icon: s.icon, color: KINDS[s.kind].color, from: s.from, to: s.to, done: true })),
  ]);
  const byDay = $derived.by(() => {
    const m = new Map<number, DayEvent>();
    // Shorter events on top of longer ones: a birthday during a trip stays visible.
    for (const e of [...events].sort((a, b) => b.to - b.from - (a.to - a.from))) for (let d = e.from; d <= e.to; d++) m.set(d, e);
    return m;
  });
  const [viewFrom, viewTo] = $derived(month ? [toDay(year, month, 1), toDay(year, month, daysInMonth(year, month))] : [toDay(year, 1, 1), toDay(year, 12, 31)]);
  const inView = $derived(events.filter((e) => e.from <= viewTo && e.to >= viewFrom).sort((a, b) => a.from - b.from));
  let hot = $state<DayEvent | null>(null);

  // ---- selecting: drag, or click the first and then the last day
  let drag: { anchor: number; moved: boolean } | null = null;
  let focusDay = $state(0);
  const tabStop = $derived(focusDay >= viewFrom && focusDay <= viewTo ? focusDay : range.from !== null && range.from >= viewFrom && range.from <= viewTo ? range.from : viewFrom);
  const dayAt = (x: number, y: number) => { const v = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-day]")?.dataset.day; return v === undefined ? null : Number(v); };
  const cellOf = (t: EventTarget | null) => { const v = (t as HTMLElement | null)?.closest<HTMLElement>("[data-day]")?.dataset.day; return v === undefined ? null : Number(v); };

  function down(e: PointerEvent) {
    const d = cellOf(e.target);
    if (d === null || e.button !== 0 || e.shiftKey || e.pointerType === "touch") return; // touch scrolls; tapping still works
    drag = { anchor: d, moved: false };
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    const d = dayAt(e.clientX, e.clientY);
    if (d === null || (d === drag.anchor && !drag.moved)) return;
    drag.moved = true;
    select(drag.anchor, d);
  }
  let swallow = false;
  function up() {
    swallow = !!drag?.moved; // a click follows the drag when it ends where it began
    drag = null;
    setTimeout(() => (swallow = false));
  }
  function click(e: MouseEvent) {
    const d = cellOf(e.target);
    if (d === null || swallow) return;
    focusDay = d;
    if (e.shiftKey && range.from !== null) select(d < range.from ? d : range.from, d < range.from ? range.to! : d);
    else if (range.open && range.from !== null) select(range.from, d);
    else select(d, d, true);
  }
  function key(e: KeyboardEvent) {
    const d = cellOf(e.target);
    if (e.key === "Escape") return void clearRange();
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (d === null || !by) return;
    e.preventDefault();
    const next = Math.min(viewTo, Math.max(viewFrom, d + by));
    focusDay = next;
    (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus();
    if (e.shiftKey) select(range.from === d && range.to !== d ? range.to! : (range.from ?? d), next);
  }

  // ---- the chosen period
  const chosen = $derived.by<Photo[]>(() => {
    if (range.from === null) return [];
    const out: Photo[] = [];
    // By day rather than by looping over the range, which may be decades long.
    for (const [d, ps] of days) if (d >= range.from && d <= range.to!) out.push(...ps);
    return out;
  });
  const places = $derived(tally(chosen, (p) => p.city ?? p.country).slice(0, 4).map(([n]) => n));
  const who = $derived.by(() => {
    const m = new Map<string, number>();
    for (const p of chosen) for (const id of p.people) { const n = personName(id); if (n) m.set(n, (m.get(n) ?? 0) + 1); }
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n]) => n);
  });
  const inside = $derived(range.from === null ? [] : events.filter((e) => e.from <= range.to! && e.to >= range.from!).sort((a, b) => a.from - b.from));
  const exact = $derived(inside.find((e) => !e.done && e.from === range.from && e.to === range.to));

  const setEnd = (which: "from" | "to", v: string) => {
    const d = parseDay(v);
    if (d === null || range.from === null) return;
    if (which === "from") select(d, Math.max(d, range.to!)); else select(Math.min(d, range.from), d);
  };
  const lastWeekend = now - ((weekday(now) + 1) % 7) - (weekday(now) === 6 || weekday(now) === 0 ? 7 : 0); // a finished one
  const presets = $derived(month
    ? [{ label: `All of ${monthName(month)}`, from: viewFrom, to: viewTo }]
    : [
        ...(year === yearOf(now) ? [{ label: "Last weekend", from: lastWeekend, to: lastWeekend + 1 }, { label: "Last 30 days", from: now - 29, to: now }] : []),
        { label: "Spring", from: toDay(year, 3, 1), to: toDay(year, 5, 31) }, { label: "Summer", from: toDay(year, 6, 1), to: toDay(year, 8, 31) },
        { label: "Autumn", from: toDay(year, 9, 1), to: toDay(year, 11, 30) }, { label: `All of ${year}`, from: toDay(year, 1, 1), to: toDay(year, 12, 31) },
      ]);
  const open = (e: DayEvent) => {
    const done = e.done ? analysis().done.find((d) => d.key === e.key)?.album : null;
    if (done) navigate(`/album/${done.id}`); else select(e.from, e.to);
  };
</script>

<svelte:window onpointermove={move} onpointerup={up} onpointercancel={up} />

<div class="ica-page">
  <header class="head">
    <div>
      <h1>Pick a <span class="grad">period</span></h1>
      <p class="ica-muted">Drag across the days, or click the first and the last one. Darker days have more photos.</p>
    </div>
    <div class="nav">
      {#if month}<button class="ica-btn" type="button" onclick={() => go(year)}>↑ {year}</button>{/if}
      <button class="ica-btn" type="button" aria-label={month ? "Previous month" : "Previous year"} onclick={() => step(-1)}>‹</button>
      <b class="when" aria-live="polite">{month ? `${monthName(month)} ${year}` : year}</b>
      <button class="ica-btn" type="button" aria-label={month ? "Next month" : "Next year"} disabled={viewTo >= now} onclick={() => step(1)}>›</button>
    </div>
  </header>

  <ScanStatus />

  <div class="years" bind:this={strip} role="group" aria-label="Year">
    {#each years as y (y)}
      {@const n = perYear.get(y) ?? 0}
      <button type="button" data-year={y} aria-pressed={y === year} title="{y}: {n.toLocaleString('en')} photos" onclick={() => go(y)}>
        <span class="col" style:height="{n ? Math.max(3, (n / most) * 36) : 0}px"></span><span class="y">{y}</span>
      </button>
    {/each}
  </div>

  <div class="layout">
    <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events (the days inside are buttons; this only listens for all of them) -->
    <div class="cal" class:year={!month} onpointerdown={down} onclick={click} onkeydown={key}>
      {#if month}
        <Month {year} {month} {days} {level} events={byDay} from={range.from} to={range.to} large focusDay={tabStop} {hot} />
      {:else}
        {#each Array(12) as _, i (i)}
          <Month {year} month={i + 1} {days} {level} events={byDay} from={range.from} to={range.to} focusDay={tabStop} {hot} ontitle={() => go(year, i + 1)} />
        {/each}
      {/if}
    </div>

    <aside class="side">
      <section class="ica-card pick" class:empty={range.from === null} aria-live="polite">
        {#if range.from !== null}
          <div class="row"><h2>{rangeLabel(range.from, range.to!)}</h2><button class="link" type="button" onclick={clearRange}>Clear</button></div>
          {#if range.open}<p class="ica-muted hint">Click another day to make it a longer period.</p>{/if}
          <div class="dates">
            <label>From <input class="ica-input" type="date" value={isoDay(range.from)} max={isoDay(now)} onchange={(e) => setEnd("from", e.currentTarget.value)} /></label>
            <label>To <input class="ica-input" type="date" value={isoDay(range.to!)} onchange={(e) => setEnd("to", e.currentTarget.value)} /></label>
          </div>
          {#if chosen.length}
            <div class="peek">{#each coverOf(chosen, 6) as id (id)}<img src={ctx().immich.assets.thumbnailUrl(id)} alt="" />{/each}</div>
          {/if}
          <p class="facts">
            <b>{chosen.length.toLocaleString("en")} photo{chosen.length === 1 ? "" : "s"}</b>{#if range.to! > range.from}{" "}over {range.to! - range.from + 1} days{/if}
            {#if places.length}<br />📍 {places.join(", ")}{/if}
            {#if who.length}<br />👥 {who.join(", ")}{/if}
            {#if !isRead(range.from)}<br /><span class="ica-muted">Still reading this period…</span>{/if}
          </p>
          <button class="ica-btn magic wide" type="button" disabled={!chosen.length} onclick={() => navigate(exact ? ideaPath(exact.key) : periodPath(range.from!, range.to!))}>✨ Make {exact ? `“${exact.title}”` : "an album"}</button>
        {:else}
          <h2>No days chosen</h2>
          <p class="ica-muted">Drag on the calendar, use a shortcut, or choose something that happened.</p>
        {/if}
        <div class="presets">{#each presets as p (p.label)}<button class="pill" type="button" aria-pressed={range.from === p.from && range.to === p.to} onclick={() => select(p.from, p.to)}>{p.label}</button>{/each}</div>
      </section>

      <section class="happened">
        <h2>What happened in {month ? monthName(month) : year}</h2>
        {#if inView.length}
          <ul>
            {#each inView as e (e.key + e.done)}
              <li>
                <button type="button" style:--k={e.color} class:on={e.from === range.from && e.to === range.to} onclick={() => open(e)}
                  onpointerenter={() => (hot = e)} onpointerleave={() => (hot = null)} onfocus={() => (hot = e)} onblur={() => (hot = null)}>
                  <span class="dot" class:done={e.done}></span>
                  <span class="t"><b>{e.icon} {e.title}</b><span class="ica-muted">{fmt(e.from, { day: "numeric", month: "short" })}{#if e.to > e.from}{" "}– {fmt(e.to, { day: "numeric", month: "short" })}{/if}{#if e.done}{" "}· has an album ✓{/if}</span></span>
                </button>
              </li>
            {/each}
          </ul>
        {:else}<p class="ica-muted">{library.phase === "done" ? "Nothing stood out, but any days you choose can become an album." : "Still looking…"}</p>{/if}
      </section>
    </aside>
  </div>
</div>

<style>
  .nav { display: flex; align-items: center; gap: 8px; }
  .when { min-width: 5ch; text-align: center; font-size: 1.15rem; font-variant-numeric: tabular-nums; }
  .years { position: relative; display: flex; gap: 2px; overflow-x: auto; margin-bottom: 20px; padding-bottom: 4px; scrollbar-width: thin; }
  .years button { all: unset; box-sizing: border-box; flex: 1 0 46px; max-width: 90px; height: 62px; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; cursor: pointer; border-radius: 8px; }
  .years .col { width: calc(100% - 10px); border-radius: 4px 4px 0 0; background: color-mix(in srgb, var(--wiz-b) 55%, var(--ica-bg)); }
  .years .y { width: 100%; text-align: center; font-size: .8rem; padding: 3px 0; border-top: 1px solid var(--ica-border); color: var(--ica-muted); font-variant-numeric: tabular-nums; }
  .years button:hover .y { color: var(--ica-fg); }
  .years button[aria-pressed="true"] .col { background: var(--wiz-a); }
  .years button[aria-pressed="true"] .y { color: var(--ica-fg); font-weight: 800; }
  .years button:focus-visible { outline: 2px solid var(--wiz-a); outline-offset: -2px; }
  .layout { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 28px; align-items: start; }
  .cal.year { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 24px 22px; }
  .side { display: flex; flex-direction: column; gap: 22px; position: sticky; top: 12px; max-height: calc(100vh - 12px - var(--dock)); }
  .side h2 { font-size: 1.05rem; margin: 0; }
  .pick { border-radius: 18px; display: flex; flex-direction: column; gap: 10px; }
  .pick p { margin: 0; }
  .row { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
  .hint { font-size: .88rem; }
  .dates { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .dates label { font-size: .78rem; color: var(--ica-muted); min-width: 0; }
  .dates input { width: 100%; padding: 7px 10px; border-radius: 10px; font-size: .86rem; }
  .peek { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
  .peek img { width: 100%; aspect-ratio: 1.3; object-fit: cover; border-radius: 6px; display: block; background: var(--ica-border); }
  .facts { font-size: .93rem; font-variant-numeric: tabular-nums; }
  .wide { justify-content: center; }
  .presets { display: flex; flex-wrap: wrap; gap: 6px; }
  .presets .pill { font-size: .82rem; padding: 4px 11px; }
  .happened { min-height: 140px; overflow-y: auto; }
  .happened ul { list-style: none; margin: 8px 0 0; padding: 0; }
  .happened button { all: unset; box-sizing: border-box; display: flex; gap: 10px; width: 100%; padding: 7px 8px; border-radius: 10px; cursor: pointer; }
  .happened button:hover, .happened button.on { background: var(--ica-surface); }
  .happened button:focus-visible { outline: 2px solid var(--wiz-a); outline-offset: -2px; }
  .dot { flex: none; width: 5px; border-radius: 3px; background: var(--k); }
  .dot.done { opacity: .4; }
  .t { display: flex; flex-direction: column; min-width: 0; font-size: .92rem; }
  .t span { font-size: .82rem; }
  @media (max-width: 900px) {
    .layout { grid-template-columns: minmax(0, 1fr); padding-bottom: 30px; }
    .side { display: contents; }
    /* The chosen period stays in reach while scrolling through the months. */
    .pick { position: sticky; bottom: var(--dock); z-index: 5; box-shadow: 0 10px 30px rgb(0 0 0 / .22); max-height: 60vh; overflow-y: auto; }
    .pick .peek { grid-template-columns: repeat(6, 1fr); }
    .pick:not(.empty) .presets { display: none; }
  }
</style>
