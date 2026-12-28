<script lang="ts">
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
  import { onMount } from "svelte";
  import { ctx, navigate, settings } from "../lib/app.svelte.ts";
  import { fmt, isoDay, monthName, monthOf, parseDay, rangeLabel, today, yearOf } from "../lib/dates.ts";
  import { KINDS, combineIdeas, coverOf, placeName, tally, type Photo, type Suggestion } from "../lib/events.ts";
  import { highlights, suggestedCount, withoutDuplicates, type PickMode } from "../lib/curate.ts";
  import { albumsOfPhoto, analysis, findIdea, editableAlbums, isRead, library, noteAlbum, personName, photo, photos } from "../lib/library.svelte.ts";
  import { addToAlbum, rememberAlbum } from "../lib/immich.ts";
  import { describeError } from "../lib/errors.ts";
  import { confetti } from "../lib/confetti.ts";
  import ScanStatus from "../components/ScanStatus.svelte";
  import Viewer from "../components/Viewer.svelte";

  let { ideaKey, from: fromProp, to: toProp }: { ideaKey?: string; from?: number; to?: number } = $props();
  const c = ctx();
  const PAGE = 400;

  // ---- where the photos come from
  // The idea is held on to: once the album exists it disappears from the suggestions, but not from this page.
  let idea = $state.raw<Suggestion | null>(null);
  let from = $state(0), to = $state(0);
  /** The dates were changed (or this is a plain period): everything in the range counts, not just the idea's photos. */
  let byRange = $state(false);
  let ready = $state(false);

  $effect(() => {
    if (ready) return;
    if (ideaKey !== undefined) {
      const found = findIdea(ideaKey, library.phase === "done");
      if (!found) return;
      idea = found; from = found.from; to = found.to;
      if (found.grow) target = found.grow.albumId;
      if (found.kind === "season" || (found.kind === "tradition" && found.ids.length > 80)) mode = "best";
      title = found.title;
      ready = true;
    } else if (isRead(fromProp!) || library.phase === "done") {
      from = fromProp!; to = toProp!; byRange = true; ready = true;
    }
  });
  // The albums are read last. If it turns out this event has an incomplete one, offer to fill that instead of making a twin.
  let targetTouched = $state(false);
  $effect(() => {
    if (!idea || idea.grow || targetTouched || busy) return;
    const now = findIdea(idea.key);
    if (now?.grow) { idea = now; target = now.grow.albumId; }
  });
  const missing = $derived(!ready && library.phase === "done");

  const source = $derived.by<Photo[]>(() => {
    if (!ready) return [];
    if (byRange) return photos().filter((p) => p.day >= from && p.day <= to);
    return idea!.ids.map(photo).filter((p): p is Photo => !!p);
  });
  function setRange(a: number, b: number) {
    from = Math.min(a, b); to = Math.max(a, b);
    byRange = true;
  }
  const editRange = (which: "from" | "to", v: string) => { const d = parseDay(v); if (d !== null) which === "from" ? setRange(d, Math.max(d, to)) : setRange(Math.min(d, from), d); };
  const scattered = $derived(!byRange && !!idea?.scattered);

  // ---- what else happened around then, to add with one click
  const nearby = $derived.by(() => {
    if (!ready || scattered) return [];
    const have = new Set(source.map((p) => p.id));
    return analysis().suggestions
      .filter((s) => !s.scattered && s.kind !== "season" && s.from <= to + 3 && s.to >= from - 3 && s.ids.some((id) => !have.has(id)))
      .sort((a, b) => a.from - b.from).slice(0, 6);
  });
  function addIdea(s: Suggestion) {
    if (byRange || !idea) return setRange(Math.min(from, s.from), Math.max(to, s.to));
    const next = combineIdeas([idea, s], photos());
    idea = next; from = next.from; to = next.to;
    if (next.grow && !targetTouched) target = next.grow.albumId;
  }

  // ---- narrowing down
  const whoFilter = new SvelteSet<string>();
  const placeFilter = new SvelteSet<string>();
  let onlyFavs = $state(false), noVideos = $state(false);
  const placeOf = (p: Photo) => p.city ?? p.country;
  const peopleHere = $derived.by(() => {
    const m = new Map<string, number>();
    for (const p of source) for (const id of p.people) if (personName(id)) m.set(id, (m.get(id) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 12);
  });
  const placesHere = $derived(tally(source, placeOf).slice(0, 12));
  const favCount = $derived(source.filter((p) => p.fav).length);
  const videoCount = $derived(source.filter((p) => p.video).length);
  const pool = $derived(source.filter((p) =>
    (!whoFilter.size || p.people.some((id) => whoFilter.has(id))) && (!placeFilter.size || placeFilter.has(placeOf(p) ?? "")) && (!onlyFavs || p.fav) && (!noVideos || !p.video)));
  const filtered = $derived(whoFilter.size + placeFilter.size > 0 || onlyFavs || noVideos);
  const flip = (s: SvelteSet<string>, v: string) => { if (!s.delete(v)) s.add(v); };

  // ---- the automatic pick, and what the user changed about it
  let mode = $state<PickMode>("all");
  let wanted = $state<number | null>(null);
  const tidy = $derived(withoutDuplicates(pool));
  const bestCount = $derived(Math.min(wanted ?? suggestedCount(tidy.length), tidy.length));
  const auto = $derived(new Set((mode === "all" ? pool : mode === "tidy" ? tidy : highlights(pool, bestCount)).map((p) => p.id)));
  const manual = new SvelteMap<string, boolean>();
  const targetAlbum = $derived(editableAlbums().find((a) => a.id === target) ?? null);
  const locked = (p: Photo) => !!targetAlbum?.members.has(p.id);
  const included = (p: Photo) => !locked(p) && (manual.get(p.id) ?? auto.has(p.id));
  const chosen = $derived(pool.filter(included));
  function set(p: Photo, on: boolean) {
    if (locked(p)) return;
    if (auto.has(p.id) === on) manual.delete(p.id); else manual.set(p.id, on);
  }
  let last: Photo | null = null;
  function toggle(p: Photo, e?: MouseEvent) {
    const on = !included(p);
    if (e?.shiftKey && last) {
      const a = visible.indexOf(last), b = visible.indexOf(p);
      if (a >= 0 && b >= 0) for (const x of visible.slice(Math.min(a, b), Math.max(a, b) + 1)) set(x, on);
    } else set(p, on);
    last = p;
  }

  // ---- by day
  let showRest = $state<boolean | null>(null);
  const restVisible = $derived(showRest ?? pool.length <= PAGE);
  // Photos that were just taken out stay in view, so a slip can be undone where it happened.
  const visible = $derived(restVisible ? pool : pool.filter((p) => included(p) || manual.has(p.id)));
  let limit = $state(PAGE);
  const groups = $derived.by(() => {
    const out: { day: number; items: Photo[] }[] = [];
    for (const p of visible.slice(0, limit)) { const g = out.at(-1); if (g?.day === p.day) g.items.push(p); else out.push({ day: p.day, items: [p] }); }
    return out;
  });
  const byDay = $derived.by(() => { const m = new Map<number, Photo[]>(); for (const p of pool) { const l = m.get(p.day); if (l) l.push(p); else m.set(p.day, [p]); } return m; });
  function toggleDay(day: number) {
    const ps = byDay.get(day)!;
    const on = !ps.some(included);
    for (const p of ps) set(p, on);
  }
  let viewing = $state<number | null>(null);

  // ---- the album
  let target = $state(""); // "" = a new album
  let title = $state("");
  let titleTouched = $state(false);
  const place = $derived(source.length ? placeName(source, analysis().home?.country ?? null) : null);
  const titles = $derived.by(() => {
    if (idea && !byRange) return idea.titles;
    if (!ready) return [];
    const month = `${monthName(monthOf(from))} ${yearOf(from)}`;
    const oneMonth = monthOf(from) === monthOf(to) && yearOf(from) === yearOf(to);
    const when = oneMonth ? month : rangeLabel(from, to);
    const who = peopleHere.filter(([, n]) => n >= source.length * 0.2).slice(0, 2).map(([id]) => personName(id)!);
    return [...new Set([...(idea?.titles ?? []), ...(place ? [`${place}, ${when}`] : []), rangeLabel(from, to), ...(oneMonth ? [month] : []), ...(who.length ? [`With ${who.join(" & ")}, ${when}`] : [])])];
  });
  $effect(() => { if (!titleTouched && ready) title = titles[0] ?? ""; });
  let description = $state("");
  let cover = $state<string | null>(null);
  const coverId = $derived(cover && chosen.some((p) => p.id === cover) ? cover : (coverOf(chosen, 1)[0] ?? null));
  // Tell when these photos are in an album already, so nobody makes the same one twice by hand.
  const already = $derived.by(() => {
    const m = new Map<string, { name: string; n: number }>();
    for (const p of chosen) for (const a of albumsOfPhoto(p.id)) { const e = m.get(a.id); if (e) e.n++; else m.set(a.id, { name: a.name, n: 1 }); }
    return [...m].map(([id, v]) => ({ id, ...v })).filter((a) => a.n >= chosen.length * 0.3 && a.id !== target).sort((a, b) => b.n - a.n)[0] ?? null;
  });

  /** Until the albums are known, this event might have one already. */
  const checking = $derived(!!idea && !library.albumsRead && !library.error);
  let busy = $state(false);
  async function finish() {
    if (busy || checking || !chosen.length) return;
    busy = true;
    const ids = chosen.map((p) => p.id);
    const key = idea?.key;
    try {
      if (targetAlbum) {
        const { id, name } = targetAlbum;
        const added = await addToAlbum(c, id, ids);
        noteAlbum(id, name, ids, key);
        await rememberAlbum(c, id, { queries: [], at: Date.now(), kind: idea?.kind ?? "period", ...(key ? { key } : {}) }).catch(() => undefined);
        c.ui.toast(`Added ${added.length} photo${added.length === 1 ? "" : "s"} to “${name}”`, { type: "success" });
        navigate(`/album/${id}`);
        return;
      }
      const wantedCover = coverId;
      const album = await c.immich.albums.create({ albumName: title.trim() || titles[0] || "New album", description: description.trim(), assetIds: ids.slice(0, 500) });
      // From here on the album exists. If something fails, open it and say what's missing instead of making another one.
      let done = ids.slice(0, 500), problem = "";
      try {
        if (ids.length > 500) done = [...done, ...(await addToAlbum(c, album.id, ids.slice(500)))];
        if (wantedCover) await c.immich.albums.update(album.id, { albumThumbnailAssetId: wantedCover });
      } catch (e) { problem = describeError(e); }
      const complete = done.length === ids.length;
      noteAlbum(album.id, album.albumName, done, complete ? key : undefined);
      await rememberAlbum(c, album.id, { queries: [], at: Date.now(), kind: idea?.kind ?? "period", ...(key && complete ? { key } : {}) }).catch(() => undefined);
      if (problem) c.ui.toast(`“${album.albumName}” was created, but ${complete ? "the cover couldn't be set" : `only ${done.length} of ${ids.length} photos were added`}: ${problem}`, { type: "error" });
      else {
        if (settings().confetti !== false) confetti();
        c.ui.toast(`“${album.albumName}” is ready`, { type: "success" });
      }
      navigate(`/album/${album.id}`);
    } catch (e) {
      c.ui.toast(describeError(e), { type: "error" });
      busy = false;
    }
  }

  onMount(() => { c.ui.setTitle("New album"); return () => c.ui.setTitle(null); });
  const back = () => navigate(ideaKey !== undefined ? "/" : `/calendar/${yearOf(fromProp!)}`);
  const modes = $derived([
    { id: "all" as const, label: "Everything", n: pool.length, hint: "Every photo" },
    { id: "tidy" as const, label: "No near-duplicates", n: tidy.length, hint: "One of each burst; favourites always stay" },
    { id: "best" as const, label: "Highlights", n: bestCount, hint: "The best of every day, favourites first" },
  ]);
</script>

<div class="ica-page page">
  <nav class="crumbs"><button class="link" type="button" onclick={back}>← {ideaKey !== undefined ? "Ideas" : "Calendar"}</button></nav>

  {#if missing}
    <div class="ica-empty">
      <p>This idea isn't here any more. It may have an album by now, or its photos changed.</p>
      <button class="ica-btn" type="button" onclick={() => navigate("/")}>See all ideas</button>
    </div>
  {:else if !ready}
    <ScanStatus />
  {:else}
    <div class="layout">
      <aside class="side">
        <div class="cover" style:--k={KINDS[idea?.kind ?? "day"].color}>
          {#if coverId}{#key coverId}<img src={c.immich.assets.thumbnailUrl(coverId, "preview")} alt="Cover" />{/key}{/if}
          {#if idea}<span class="kind">{idea.icon} {KINDS[idea.kind].label}</span>{/if}
        </div>

        <label class="field">Album
          <select class="ica-select" bind:value={target} onchange={() => (targetTouched = true)}>
            <option value="">✨ New album</option>
            {#if editableAlbums().length}<optgroup label="Add to an album you have">{#each editableAlbums() as a (a.id)}<option value={a.id}>{a.name}</option>{/each}</optgroup>{/if}
          </select>
        </label>
        {#if !targetAlbum}
          <label class="field">Title <input class="ica-input title" bind:value={title} oninput={() => (titleTouched = true)} maxlength="200" /></label>
          {#if titles.length > 1}
            <div class="names" role="group" aria-label="Other titles">
              {#each titles.filter((t) => t !== title).slice(0, 4) as t (t)}<button class="pill" type="button" onclick={() => { title = t; titleTouched = true; }}>{t}</button>{/each}
            </div>
          {/if}
          <label class="field">Description <textarea class="ica-input desc" rows="2" placeholder="Optional" bind:value={description}></textarea></label>
        {/if}
        {#if already}
          <p class="note">{already.n === chosen.length ? "All" : already.n.toLocaleString("en")} of these photos are in “{already.name}” already. <button class="link" type="button" onclick={() => navigate(`/album/${already!.id}`)}>Open it</button></p>
        {/if}
        <div class="cta">
          <button class="ica-btn magic wide" type="button" disabled={busy || checking || !chosen.length} onclick={finish}>
            {#if busy}Working on it…{:else if checking}Checking your albums…{:else if targetAlbum}Add {chosen.length.toLocaleString("en")} photo{chosen.length === 1 ? "" : "s"}{:else}✨ Create album with {chosen.length.toLocaleString("en")} photo{chosen.length === 1 ? "" : "s"}{/if}
          </button>
        </div>
      </aside>

      <main>
        <section class="ica-card tools">
          {#if scattered}
            <div class="line"><span class="lab">When</span><span>{yearOf(from)}–{yearOf(to)}, on {byDay.size.toLocaleString("en")} different days</span></div>
          {:else}
            <div class="line"><span class="lab">When</span>
              <button class="pill" type="button" title="Start a day earlier" aria-label="Start a day earlier" onclick={() => setRange(from - 1, to)}>−1 day</button>
              <input class="ica-input date" type="date" aria-label="First day" value={isoDay(from)} max={isoDay(today())} onchange={(e) => editRange("from", e.currentTarget.value)} />
              <span class="ica-muted">to</span>
              <input class="ica-input date" type="date" aria-label="Last day" value={isoDay(to)} onchange={(e) => editRange("to", e.currentTarget.value)} />
              <button class="pill" type="button" title="End a day later" aria-label="End a day later" onclick={() => setRange(from, to + 1)}>+1 day</button>
              {#if idea && byRange}<button class="link" type="button" onclick={() => { from = idea!.from; to = idea!.to; byRange = false; }}>Reset</button>{/if}
            </div>
          {/if}
          {#if nearby.length}
            <div class="line"><span class="lab">Add</span>{#each nearby as s (s.key)}<button class="pill" type="button" title="Combine with this idea" onclick={() => addIdea(s)}>＋ {s.icon} {s.title} <span class="n">{s.ids.length}</span></button>{/each}</div>
          {/if}
          <div class="line"><span class="lab">Pick</span>
            <div class="modes" role="group" aria-label="Which photos">
              {#each modes as m (m.id)}<button type="button" aria-pressed={mode === m.id} title={m.hint} onclick={() => { mode = m.id; manual.clear(); }}>{m.label} <span class="n">{m.n.toLocaleString("en")}</span></button>{/each}
            </div>
            {#if mode === "best" && tidy.length > 10}
              <label class="slide">Fewer <input type="range" min={Math.min(10, tidy.length)} max={Math.min(300, tidy.length)} step="5" value={bestCount} oninput={(e) => (wanted = Number(e.currentTarget.value))} aria-label="Number of highlights" /> More</label>
            {/if}
          </div>
          {#if peopleHere.length > 1}
            <div class="line"><span class="lab">Who</span>{#each peopleHere as [id, n] (id)}<button class="pill" type="button" aria-pressed={whoFilter.has(id)} onclick={() => flip(whoFilter, id)}>{personName(id)} <span class="n">{n}</span></button>{/each}</div>
          {/if}
          {#if placesHere.length > 1}
            <div class="line"><span class="lab">Where</span>{#each placesHere as [name, n] (name)}<button class="pill" type="button" aria-pressed={placeFilter.has(name)} onclick={() => flip(placeFilter, name)}>{name} <span class="n">{n}</span></button>{/each}</div>
          {/if}
          {#if favCount || videoCount || filtered}
            <div class="line"><span class="lab">Only</span>
              {#if favCount || onlyFavs}<button class="pill" type="button" aria-pressed={onlyFavs} onclick={() => (onlyFavs = !onlyFavs)}>♥ Favourites <span class="n">{favCount}</span></button>{/if}
              {#if videoCount || noVideos}<button class="pill" type="button" aria-pressed={noVideos} onclick={() => (noVideos = !noVideos)}>No videos <span class="n">−{videoCount}</span></button>{/if}
              {#if filtered}<button class="link" type="button" onclick={() => { whoFilter.clear(); placeFilter.clear(); onlyFavs = noVideos = false; }}>Clear filters</button>{/if}
            </div>
          {/if}
        </section>

        <div class="bar">
          <span><b>{chosen.length.toLocaleString("en")}</b> of {pool.length.toLocaleString("en")} photos in the album <span class="ica-muted">· click a photo to take it out or put it back, shift-click for a range</span></span>
          {#if chosen.length < pool.length}<button class="link" type="button" onclick={() => (showRest = !restVisible)}>{restVisible ? "Hide" : "Show"} the ones left out</button>{/if}
        </div>

        {#each groups as g (g.day)}
          {@const day = byDay.get(g.day) ?? []}
          {@const n = day.filter(included).length}
          <section class="day">
            <h3><span>{fmt(g.day, { weekday: "long", day: "numeric", month: "long", ...(yearOf(from) !== yearOf(to) ? { year: "numeric" } : {}) })}</span>
              <span class="ica-muted">{tally(day, placeOf).slice(0, 2).map(([x]) => x).join(", ")}</span>
              <span class="grow"></span><span class="ica-muted cnt">{n} of {day.length}</span>
              <button class="pill" type="button" disabled={day.every(locked)} onclick={() => toggleDay(g.day)}>{n ? "Leave out day" : "Add day"}</button></h3>
            <div class="grid">
              {#each g.items as p (p.id)}
                {@const on = included(p)}
                <div class="tile" class:off={!on} class:locked={locked(p)}>
                  <button class="hit" type="button" aria-pressed={on} disabled={locked(p)} aria-label="{p.name}, {on ? 'in the album' : 'left out'}" onclick={(e) => toggle(p, e)}>
                    <img src={c.immich.assets.thumbnailUrl(p.id)} alt="" loading="lazy" decoding="async" />
                    <span class="check" aria-hidden="true">{on ? "✓" : ""}</span>
                    {#if locked(p)}<span class="tag">In album</span>{:else if p.id === coverId}<span class="tag">★ Cover</span>{/if}
                    <span class="marks" aria-hidden="true">{p.video ? "▶ " : ""}{p.fav ? "♥" : ""}</span>
                  </button>
                  <button class="zoom" type="button" aria-label="View {p.name}" title="View" onclick={() => (viewing = visible.indexOf(p))}>⤢</button>
                </div>
              {/each}
            </div>
          </section>
        {:else}
          <div class="ica-empty">{source.length ? "No photos match these filters." : "There are no photos in this period."}</div>
        {/each}
        {#if visible.length > limit}<div class="more"><button class="ica-btn" type="button" onclick={() => (limit += PAGE)}>Show more ({(visible.length - limit).toLocaleString("en")} left)</button></div>{/if}
      </main>
    </div>
  {/if}
</div>

{#if viewing !== null}
  <Viewer photos={visible} bind:index={viewing} {included} {locked} {coverId} ontoggle={(p) => toggle(p)} oncover={(p) => { set(p, true); cover = p.id; }} onclose={() => (viewing = null)} />
{/if}

<style>
  .page { padding-bottom: 60px; }
  .layout { display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: 28px; align-items: start; }
  .side { position: sticky; top: 12px; max-height: calc(100vh - 12px - var(--dock)); overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
  .cover { position: relative; aspect-ratio: 4 / 3; border-radius: 18px; overflow: hidden; background: color-mix(in srgb, var(--k) 20%, var(--ica-surface)); }
  .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .cover .kind { position: absolute; left: 10px; bottom: 10px; }
  .field { display: flex; flex-direction: column; gap: 4px; font-size: .82rem; font-weight: 600; color: var(--ica-muted); }
  .field > * { width: 100%; border-radius: 12px; font-size: .98rem; font-weight: 400; }
  .field .title { font-weight: 700; font-size: 1.08rem; }
  .desc { resize: vertical; }
  .names { display: flex; flex-wrap: wrap; gap: 5px; }
  .names .pill { font-size: .8rem; font-weight: 500; padding: 4px 10px; white-space: normal; text-align: left; border-radius: 12px; }
  .note { margin: 0; font-size: .88rem; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--wiz-b) 18%, var(--ica-bg)); }
  .note .link { text-decoration: underline; color: inherit; }
  .wide { width: 100%; justify-content: center; padding: 11px 16px; }
  .tools { border-radius: 18px; display: flex; flex-direction: column; gap: 10px; }
  .line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .lab { width: 52px; flex: none; font-size: .82rem; font-weight: 600; color: var(--ica-muted); }
  .line .pill { padding: 4px 11px; font-size: .85rem; }
  .date { padding: 5px 10px; border-radius: 10px; font-size: .9rem; }
  .modes { display: inline-flex; flex-wrap: wrap; padding: 3px; border-radius: 14px; background: var(--ica-bg); border: 1px solid var(--ica-border); }
  .modes button { border: 0; background: none; color: var(--ica-muted); font: inherit; font-size: .88rem; font-weight: 600; padding: 6px 13px; border-radius: 11px; cursor: pointer; }
  .modes button[aria-pressed="true"] { background: var(--ica-fg); color: var(--ica-bg); }
  .modes button:focus-visible { outline: 2px solid var(--wiz-a); outline-offset: 1px; }
  .n { font-weight: 500; opacity: .7; font-variant-numeric: tabular-nums; }
  .slide { display: inline-flex; align-items: center; gap: 8px; font-size: .84rem; color: var(--ica-muted); margin-left: 8px; }
  .slide input { accent-color: var(--wiz-a); width: 130px; }
  .bar { display: flex; justify-content: space-between; gap: 6px 16px; flex-wrap: wrap; margin: 16px 0 4px; font-variant-numeric: tabular-nums; }
  .day { content-visibility: auto; contain-intrinsic-size: auto 420px; }
  h3 { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; font-size: 1rem; margin: 18px 0 8px; }
  h3 .ica-muted { font-weight: 400; font-size: .88rem; }
  h3 .pill { font-size: .8rem; padding: 3px 11px; }
  .cnt { font-variant-numeric: tabular-nums; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 5px; }
  .tile { position: relative; aspect-ratio: 1; border-radius: 9px; overflow: hidden; background: var(--ica-surface); }
  .hit { all: unset; position: relative; display: block; width: 100%; height: 100%; cursor: pointer; }
  .hit:disabled { cursor: default; }
  .hit:focus-visible { box-shadow: inset 0 0 0 4px var(--wiz-a); }
  .hit:focus-visible img { opacity: .8; }
  .tile img { width: 100%; height: 100%; object-fit: cover; display: block; transition: opacity .15s, filter .15s; }
  .off img { opacity: .32; filter: grayscale(.8); }
  .off:hover img { opacity: .6; }
  .check { position: absolute; top: 7px; left: 7px; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 900; color: #fff; background: var(--wiz-a); border: 2px solid #fff; }
  .off .check { background: rgb(0 0 0 / .35); }
  .locked .check { display: none; }
  .tag { position: absolute; left: 7px; bottom: 7px; padding: 1px 8px; border-radius: 999px; font-size: .73rem; font-weight: 700; color: #fff; background: rgb(0 0 0 / .65); }
  .marks { position: absolute; right: 8px; bottom: 6px; color: #fff; font-size: .85rem; text-shadow: 0 1px 3px rgb(0 0 0 / .8); }
  .zoom { position: absolute; top: 6px; right: 6px; width: 28px; height: 28px; border-radius: 50%; border: 0; background: rgb(0 0 0 / .55); color: #fff; cursor: pointer; opacity: 0; transition: opacity .15s; }
  .tile:hover .zoom, .zoom:focus-visible { opacity: 1; }
  .more { display: flex; justify-content: center; padding: 24px; }
  @media (hover: none) { .zoom { opacity: .8; } }
  @media (max-width: 860px) {
    .layout { grid-template-columns: minmax(0, 1fr); gap: 16px; }
    .side { position: static; max-height: none; overflow: visible; }
    .cover { aspect-ratio: 2.4; }
    .cta { position: fixed; left: 16px; right: 16px; bottom: var(--dock); z-index: 10; }
    .page { padding-bottom: 70px; }
    .lab { width: 100%; }
    .grid { grid-template-columns: repeat(auto-fill, minmax(98px, 1fr)); }
  }
</style>
