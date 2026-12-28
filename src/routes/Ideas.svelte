<script lang="ts">
  import { SvelteSet } from "svelte/reactivity";
  import { ctx, navigate } from "../lib/app.svelte.ts";
  import { dateOf, today, yearOf } from "../lib/dates.ts";
  import { KINDS, combineIdeas, type Kind, type Suggestion } from "../lib/events.ts";
  import { analysis, clearDismissed, hiddenCount, library, people, photos, rescan, setDismissed } from "../lib/library.svelte.ts";
  import { describeError } from "../lib/errors.ts";
  import { ideaPath } from "../lib/paths.ts";
  import { filters } from "../lib/view.svelte.ts";
  import IdeaCard from "../components/IdeaCard.svelte";
  import ScanStatus from "../components/ScanStatus.svelte";

  const c = ctx();
  const all = $derived(analysis().suggestions);
  const isAcross = (s: Suggestion) => s.kind === "tradition";

  const text = $derived(filters.text.trim().toLowerCase());
  const matchesText = (s: Suggestion) => !text || [s.title, s.why, ...s.places, ...s.people].some((x) => x.toLowerCase().includes(text));
  const inYear = $derived(all.filter((s) => (filters.year === null || (isAcross(s) ? false : yearOf(s.from) <= filters.year && yearOf(s.to) >= filters.year)) && matchesText(s)));
  const count = (k: Kind) => inYear.filter((s) => s.kind === k).length;
  const kinds = $derived((Object.keys(KINDS) as Kind[]).filter((k) => all.some((s) => s.kind === k)));
  const shown = $derived(filters.kind === null ? inYear : inYear.filter((s) => s.kind === filters.kind));
  const years = $derived([...new Set(all.filter((s) => !isAcross(s)).map((s) => yearOf(s.from)))].sort((a, b) => b - a));

  // The front row: strong ideas, with a nudge for what's recent or happened around this time of year.
  const now = today();
  const timely = (s: Suggestion) => {
    const age = now - s.to;
    if (age >= 0 && age < 90) return 25 - age / 6;
    if (s.scattered || s.kind === "season") return 0;
    const d = dateOf(s.from);
    const anniversary = Math.abs((Date.UTC(dateOf(now).getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 864e5) - now);
    return (anniversary <= 7 ? 10 : 0) - age / 730;
  };
  const browsing = $derived(filters.kind === null && filters.year === null && !text);
  const top = $derived.by(() => {
    if (!browsing || shown.length < 7) return [];
    const out: Suggestion[] = [];
    for (const s of [...shown].sort((a, b) => b.score + timely(b) - a.score - timely(a))) {
      if (out.filter((o) => o.kind === s.kind).length < (s.kind === "trip" ? 2 : 1)) out.push(s); // variety
      if (out.length === 3) break;
    }
    return out;
  });
  const groups = $derived.by(() => {
    const m = new Map<string, Suggestion[]>();
    for (const s of shown) {
      if (top.includes(s)) continue;
      const k = isAcross(s) ? "Through the years" : String(yearOf(s.from));
      const l = m.get(k); if (l) l.push(s); else m.set(k, [s]);
    }
    return [...m].sort(([a], [b]) => (a.length > 4 ? -1 : b.length > 4 ? 1 : Number(b) - Number(a)));
  });

  // ---- combining: choose cards, then make one album of them
  const picked = new SvelteSet<string>();
  const pick = (s: Suggestion) => { hidden = null; if (!picked.delete(s.key)) picked.add(s.key); };
  const chosen = $derived(all.filter((s) => picked.has(s.key)));
  const combined = $derived(chosen.length ? combineIdeas(chosen, photos()) : null);
  // The key travels in the address, and the host accepts at most 500 characters.
  const tooMany = $derived(!!combined && ideaPath(combined.key).length > 480);

  let hidden = $state<Suggestion | null>(null);
  async function dismiss(s: Suggestion) {
    hidden = s;
    try { await setDismissed(s.key, true); } catch (e) { c.ui.toast(describeError(e), { type: "error" }); }
  }
  async function undo() {
    const s = hidden!;
    hidden = null;
    try { await setDismissed(s.key, false); } catch (e) { c.ui.toast(describeError(e), { type: "error" }); }
  }
  async function bringBack() {
    hidden = null;
    try { await clearDismissed(); } catch (e) { c.ui.toast(describeError(e), { type: "error" }); }
  }

  const done = $derived(library.phase === "done");
  const tips = $derived(!done || !library.count ? [] : [
    ...(analysis().locatedShare < 0.2 ? ["Few of your photos have a location, so trips are hard to find. Photos taken with a phone usually have one if the camera app may use it."] : []),
    ...(!c.permissions.immich.includes("person.read") ? ["Birthdays need permission to read people."]
      : people().some((p) => p.birth) ? [] : ["Set birth dates in Immich (People → a person → Set date of birth) and birthdays will show up here."]),
    ...(library.albumsFailed ? ["Your albums couldn't be read, so some ideas may already have one."] : []),
  ]);
</script>

<div class="ica-page">
  <header class="head">
    <div>
      <h1>Album <span class="grad">ideas</span></h1>
      <p class="ica-muted">
        {#if done && library.count}{all.length} ideas from {library.count.toLocaleString("en")} photos{#if analysis().home?.city}. Trips are measured from {analysis().home!.city}{/if}.
        {:else}Trips, holidays, birthdays and big days, found in your own photos.{/if}
      </p>
    </div>
  </header>

  <ScanStatus />

  {#if all.length}
    <div class="filters">
      <div class="kinds" role="group" aria-label="Kind of idea">
        <button class="pill" type="button" aria-pressed={filters.kind === null} onclick={() => (filters.kind = null)}>All <span class="n">{inYear.length}</span></button>
        {#each kinds as k (k)}
          {@const n = count(k)}
          <button class="pill" type="button" aria-pressed={filters.kind === k} disabled={!n && filters.kind !== k} onclick={() => (filters.kind = filters.kind === k ? null : k)}>{KINDS[k].icon} {KINDS[k].plural} <span class="n">{n}</span></button>
        {/each}
      </div>
      <div class="ica-row">
        <select class="ica-select" aria-label="Year" value={filters.year ?? ""} onchange={(e) => (filters.year = Number(e.currentTarget.value) || null)}>
          <option value="">Every year</option>
          {#each years as y (y)}<option value={y}>{y}</option>{/each}
        </select>
        <input class="ica-input find" type="search" placeholder="Place, person, event…" aria-label="Filter ideas" bind:value={filters.text} />
      </div>
    </div>
  {/if}

  {#if top.length}
    <h2>Good ones to start with</h2>
    <div class="top">{#each top as s (s.key)}<IdeaCard idea={s} large selecting={picked.size > 0} selected={picked.has(s.key)} onselect={() => pick(s)} ondismiss={() => dismiss(s)} />{/each}</div>
  {/if}
  {#each groups as [label, items] (label)}
    <h2>{label} <span class="ica-muted n">{items.length}</span></h2>
    <div class="grid">{#each items as s (s.key)}<IdeaCard idea={s} selecting={picked.size > 0} selected={picked.has(s.key)} onselect={() => pick(s)} ondismiss={() => dismiss(s)} />{/each}</div>
  {/each}

  {#if !shown.length && (done || all.length)}
    <div class="ica-empty">
      {#if all.length}
        <p>No ideas match these filters.</p>
        <button class="ica-btn" type="button" onclick={() => Object.assign(filters, { kind: null, year: null, text: "" })}>Clear filters</button>
      {:else if library.count}
        <p>No events stood out, or they all have albums already. You can still pick any period yourself.</p>
        <button class="ica-btn magic" type="button" onclick={() => navigate("/calendar")}>📅 Open the calendar</button>
      {:else}<p>There are no photos in your timeline yet.</p>{/if}
    </div>
  {:else if !all.length && !library.error}
    <div class="grid" aria-hidden="true">{#each Array(6) as _, i (i)}<div class="ghost"></div>{/each}</div>
  {/if}

  {#if done}
    <footer class="ica-muted">
      {#each tips as t (t)}<p>💡 {t}</p>{/each}
      <p>
        <button class="link" type="button" onclick={() => rescan()}>Look again</button>
        {#if hiddenCount()}<span> · </span><button class="link" type="button" onclick={bringBack}>Bring back {hiddenCount()} hidden idea{hiddenCount() === 1 ? "" : "s"}</button>{/if}
      </p>
    </footer>
  {/if}
</div>

<svelte:window onkeydown={(e) => { if (e.key === "Escape") picked.clear(); }} />

{#if combined}
  <div class="snack combine" role="status">
    <span><b>{combined.titles[0]}</b><br />{chosen.length === 1 ? "Now choose the ideas that belong with it" : `${chosen.length} ideas, ${combined.ids.length.toLocaleString("en")} photos${tooMany ? ". That's too many ideas for one go" : ""}`}</span>
    <button type="button" onclick={() => picked.clear()}>Cancel</button>
    <button class="ica-btn magic go" type="button" disabled={chosen.length < 2 || tooMany} onclick={() => navigate(ideaPath(combined!.key))}>Make one album</button>
  </div>
{:else if hidden}
  <div class="snack" role="status"><span>Hidden: {hidden.title}</span><button type="button" onclick={undo}>Undo</button><button type="button" aria-label="Close" onclick={() => (hidden = null)}>✕</button></div>
{/if}

<style>
  .filters { display: flex; justify-content: space-between; gap: 10px 20px; flex-wrap: wrap; margin-bottom: 6px; }
  .kinds { display: flex; gap: 6px; flex-wrap: wrap; }
  .find { width: 210px; }
  h2 { font-size: 1.2rem; margin: 26px 0 12px; }
  h2 .n { font-size: .9rem; font-weight: 500; }
  .top { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 18px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 16px; }
  .ghost { aspect-ratio: 1.15; border-radius: 18px; background: var(--ica-surface); animation: pulse 1.2s ease-in-out infinite alternate; }
  footer { margin: 36px 0 20px; font-size: .92rem; }
  footer p { margin: 0 0 8px; }
  .snack { position: fixed; left: 50%; bottom: var(--dock); transform: translateX(-50%); display: flex; gap: 14px; align-items: center; padding: 10px 18px; border-radius: 14px; background: var(--ica-fg); color: var(--ica-bg); box-shadow: 0 10px 30px rgb(0 0 0 / .3); z-index: 20; max-width: calc(100vw - 24px); }
  .snack button { border: 0; background: none; color: inherit; font: inherit; font-weight: 800; cursor: pointer; padding: 4px; text-decoration: underline; }
  .combine .go { color: #fff; text-decoration: none; padding: 9px 18px; white-space: nowrap; background: linear-gradient(110deg, var(--wiz-a), var(--wiz-b)); }
  .combine { width: max-content; }
  @media (max-width: 560px) { .combine { flex-wrap: wrap; justify-content: flex-end; gap: 6px 14px; width: calc(100vw - 24px); box-sizing: border-box; } .combine span { flex: 1 0 100%; } }
  .snack button:last-child { text-decoration: none; }
  @keyframes pulse { to { opacity: .45; } }
  @media (prefers-reduced-motion: reduce) { .ghost { animation: none; } }
  @media (max-width: 640px) {
    .filters { display: grid; grid-template-columns: minmax(0, 1fr); }
    .kinds { flex-wrap: nowrap; overflow-x: auto; margin: 0 -24px; padding: 2px 24px; scrollbar-width: none; }
    .find { flex: 1; width: auto; }
  }
</style>
