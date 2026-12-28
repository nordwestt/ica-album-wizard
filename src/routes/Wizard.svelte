<script lang="ts">
  import type { Album, Asset } from "@immich-community-apps/sdk";
  import { SvelteMap } from "svelte/reactivity";
  import { onMount, tick } from "svelte";
  import { ctx, mood, navigate, settings } from "../lib/app.svelte.ts";
  import { MODE_COPY, SUGGESTIONS, albumDescription, albumName, pick, shuffle } from "../lib/suggestions.ts";
  import { allAlbumAssetIds, rememberAlbum } from "../lib/immich.ts";
  import { noteAlbum } from "../lib/library.svelte.ts";
  import { describeError } from "../lib/errors.ts";
  import { confetti } from "../lib/confetti.ts";
  import ModeToggle from "../components/ModeToggle.svelte";
  import PhotoTile from "../components/PhotoTile.svelte";

  let { albumId, initialQuery = "" }: { albumId?: string; initialQuery?: string } = $props();

  const c = ctx();
  const copy = $derived(MODE_COPY[mood.mode]);

  // Target album when adding to an existing one.
  let target = $state<Album | null>(null);
  let alreadyIn = $state(new Set<string>());

  // Search state.
  let input = $state("");
  let query = $state("");
  let results = $state<Asset[]>([]);
  let total = $state(0);
  let nextPage = $state<string | null>(null);
  let loading = $state(false);
  let error = $state<string | null>(null);
  let lastClicked = -1;
  let searchSeq = 0;

  // The basket: picks survive across searches, remembering which spell found them.
  const picked = new SvelteMap<string, { asset: Asset; query: string }>();
  const spells = $derived([...new Set([...picked.values()].map((p) => p.query))]);

  // First view of a mood leads with its classics ("cat in a box", "lake reflections", …); "More ideas" shuffles.
  let suggestions = $state<string[]>([]);
  const reshuffle = (classicsFirst = false) => {
    const all = SUGGESTIONS[mood.mode];
    const rest = shuffle(classicsFirst ? all.slice(2) : all.filter((s) => !suggestions.includes(s)));
    suggestions = (classicsFirst ? [...all.slice(0, 2), ...rest] : [...rest, ...shuffle(suggestions)]).slice(0, 8);
  };
  reshuffle(true);

  let name = $state("");
  let nameTouched = $state(false);
  let rerolls = $state(0);
  $effect(() => {
    // Re-suggest a name whenever the spells, mood or dice change, unless the user typed their own.
    void rerolls;
    if (!nameTouched) name = albumName(mood.mode, spells);
  });

  let busy = $state(false);
  let searchEl: HTMLInputElement;

  onMount(() => {
    c.ui.setTitle(albumId ? "Add photos" : "New album");
    if (albumId) {
      c.immich.albums.get(albumId).then((a) => {
        target = a;
        c.ui.setTitle(`Add to ${a.albumName}`);
      }).catch((e) => (error = describeError(e)));
      allAlbumAssetIds(c, albumId).then((s) => (alreadyIn = s)).catch(() => undefined);
    }
    if (initialQuery) {
      input = initialQuery;
      void search(initialQuery);
    } else searchEl?.focus();
    return () => c.ui.setTitle(null);
  });

  async function search(q: string, append = false) {
    q = q.trim();
    if (!q || (loading && append)) return;
    const seq = ++searchSeq;
    loading = true;
    error = null;
    if (!append) {
      query = q;
      results = [];
      nextPage = null;
      lastClicked = -1;
    }
    try {
      const page = append && nextPage ? Number(nextPage) : 1;
      const r = await c.immich.search.smart({ query: q, size: settings().pageSize ?? 60, page });
      if (seq !== searchSeq) return;
      results = append ? [...results, ...r.items] : r.items;
      total = r.total;
      nextPage = r.nextPage;
    } catch (e) {
      if (seq === searchSeq) error = describeError(e);
    } finally {
      if (seq === searchSeq) loading = false;
    }
  }

  function cast(q: string) {
    input = q;
    void search(q);
  }

  function surprise() {
    const options = SUGGESTIONS[mood.mode].filter((s) => s !== query);
    cast(pick(options));
  }

  const selectable = (a: Asset) => !alreadyIn.has(a.id);

  function toggle(a: Asset, index: number, e: MouseEvent) {
    if (e.shiftKey && lastClicked >= 0) {
      const [from, to] = [Math.min(lastClicked, index), Math.max(lastClicked, index)];
      const on = !picked.has(a.id);
      for (const r of results.slice(from, to + 1)) {
        if (!selectable(r)) continue;
        if (on) picked.set(r.id, { asset: r, query });
        else picked.delete(r.id);
      }
    } else if (picked.has(a.id)) picked.delete(a.id);
    else picked.set(a.id, { asset: a, query });
    lastClicked = index;
  }

  const selectableResults = $derived(results.filter(selectable));
  const allPicked = $derived(selectableResults.length > 0 && selectableResults.every((a) => picked.has(a.id)));
  function pickAll() {
    if (allPicked) selectableResults.forEach((a) => picked.delete(a.id));
    else selectableResults.forEach((a) => !picked.has(a.id) && picked.set(a.id, { asset: a, query }));
  }

  async function emptyBasket() {
    if (picked.size > 5 && !(await c.ui.confirm({ title: `Put back all ${picked.size} photos?`, confirmText: "Empty basket", danger: true }))) return;
    picked.clear();
  }

  async function finish() {
    if (!picked.size || busy) return;
    busy = true;
    const ids = [...picked.keys()];
    const queries = spells;
    try {
      if (albumId) {
        const res = await c.immich.albums.addAssets(albumId, ids);
        const added = res.filter((r) => r.success).length;
        noteAlbum(albumId, target?.albumName ?? "", ids);
        await rememberAlbum(c, albumId, { mode: mood.mode, queries, at: Date.now() }).catch(() => undefined);
        c.ui.toast(`Added ${added} photo${added === 1 ? "" : "s"} to “${target?.albumName ?? "your album"}”`, { type: "success" });
        navigate(`/album/${albumId}`);
      } else {
        const finalName = name.trim() || albumName(mood.mode, queries);
        const album = await c.immich.albums.create({ albumName: finalName, description: albumDescription(mood.mode, queries), assetIds: ids });
        await rememberAlbum(c, album.id, { mode: mood.mode, queries, at: Date.now() }).catch(() => undefined);
        noteAlbum(album.id, album.albumName, ids);
        if (settings().confetti !== false) confetti(mood.mode === "nice" ? ["#3fc1c9", "#ffd27a", "#f6a6c1", "#ffffff", "#9fd8b3"] : undefined);
        c.ui.toast(mood.mode === "silly" ? `✨ Poof! “${album.albumName}” has been conjured` : `“${album.albumName}” is ready`, { type: "success" });
        navigate(`/album/${album.id}`);
      }
    } catch (e) {
      c.ui.toast(describeError(e), { type: "error" });
      busy = false;
    }
  }

  function onMoodChange() {
    reshuffle(true);
    nameTouched = false;
    void tick().then(() => searchEl?.focus());
  }

  const basketThumbs = $derived([...picked.values()].slice(-5).reverse());
</script>

<div class="ica-page page">
  {#if albumId}
    <nav class="crumbs"><button class="link" type="button" onclick={() => navigate(`/album/${albumId}`)}>← {target?.albumName ?? "Back to album"}</button></nav>
  {/if}

  <header class="hero">
    <div>
      <h1>
        {#if albumId}Add photos{#if target}{" "}to <span class="grad">{target.albumName}</span>{/if}
        {:else}<span class="wand" aria-hidden="true">🪄</span> Conjure a <span class="grad">new album</span>{/if}
      </h1>
      <p class="ica-muted tag">{copy.tagline}</p>
    </div>
    <ModeToggle onchange={onMoodChange} />
  </header>

  <form class="spell" onsubmit={(e) => { e.preventDefault(); void search(input); }}>
    <span class="orb" aria-hidden="true">🔮</span>
    <input bind:this={searchEl} bind:value={input} type="search" aria-label="Describe the photos you want" placeholder={copy.placeholder} enterkeyhint="search" />
    <button class="ica-btn magic" type="submit" disabled={!input.trim()}>Search</button>
  </form>

  <div class="chips" aria-label="Suggestions">
    {#key suggestions}
      {#each suggestions as s, i (s)}
        <button type="button" class="chip" class:active={s === query} style:animation-delay="{i * 35}ms" onclick={() => cast(s)}>{s}</button>
      {/each}
    {/key}
    <button type="button" class="chip ghost" onclick={() => reshuffle()} title="Show other ideas">🔀 More ideas</button>
    <button type="button" class="chip ghost" onclick={surprise} title="Search for something random">🎲 Surprise me</button>
  </div>

  <section class="results" aria-live="polite">
    {#if error}
      <div class="notice error">😵 {error}</div>
    {:else if loading && !results.length}
      <div class="notice"><div class="ica-spinner"></div> {mood.mode === "silly" ? "Rummaging through your photos for" : "Looking for"} “{query}”…</div>
    {:else if query && !results.length}
      <div class="notice">🙈 {copy.empty}</div>
    {:else if results.length}
      <div class="bar">
        <span><b>Best matches</b> for “{query}” <span class="ica-muted">· click to pick, shift-click for a range</span></span>
        <span class="grow"></span>
        <button class="ica-btn" type="button" onclick={pickAll} disabled={!selectableResults.length}>{allPicked ? "Unpick these" : "Pick all shown"}</button>
      </div>
      <div class="grid">
        {#each results as a, i (a.id)}
          <PhotoTile asset={a} selected={picked.has(a.id)} disabled={alreadyIn.has(a.id)} badge={alreadyIn.has(a.id) ? "Already in album" : undefined}
            delay={Math.min(i % 60, 30) * 12} onselect={(e) => toggle(a, i, e)} />
        {/each}
      </div>
      {#if nextPage}
        <div class="more"><button class="ica-btn" type="button" disabled={loading} onclick={() => search(query, true)}>{loading ? "Summoning…" : "Show more"}</button></div>
      {/if}
    {:else}
      <div class="intro ica-card">
        <div class="big" aria-hidden="true">{mood.mode === "silly" ? "🐈📦" : "🌅🏞️"}</div>
        <p><b>Describe what you're after</b> in plain words, or tap a suggestion. Pick the photos you love from each search; your basket keeps them while you try more spells. When you're happy, {albumId ? "add them to the album" : "name the album and conjure it"}.</p>
      </div>
    {/if}
  </section>
</div>

<div class="basket" class:open={picked.size > 0} aria-hidden={picked.size === 0}>
  <div class="inner">
    <div class="stack" aria-hidden="true">
      {#each basketThumbs as p, i (p.asset.id)}
        <img src={c.immich.assets.thumbnailUrl(p.asset.id)} alt="" style:--i={i} />
      {/each}
    </div>
    <div class="count">
      <b>{picked.size} photo{picked.size === 1 ? "" : "s"}</b> in your basket
      <div class="ica-muted small">from {spells.map((s) => `“${s}”`).join(", ")}</div>
    </div>
    <span class="grow"></span>
    {#if !albumId}
      <div class="name">
        <input class="ica-input" aria-label="Album name" bind:value={name} oninput={() => (nameTouched = true)} maxlength="120" />
        <button class="dice" type="button" title="Suggest another name" aria-label="Suggest another name" onclick={() => { nameTouched = false; rerolls++; }}>🎲</button>
      </div>
    {/if}
    <button class="ica-btn subtle" type="button" onclick={emptyBasket} tabindex={picked.size ? 0 : -1}>Empty</button>
    <button class="ica-btn magic big" type="button" onclick={finish} disabled={busy || !picked.size} tabindex={picked.size ? 0 : -1}>
      {#if busy}Casting…{:else if albumId}Add {picked.size} to album{:else}✨ {copy.cta}{/if}
    </button>
  </div>
</div>

<style>
  .page { padding-bottom: 140px; }
  .hero { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; margin: 6px 0 18px; }
  .hero h1 { font-size: clamp(1.6rem, 3vw, 2.3rem); margin-bottom: .2em; }
  .tag { margin: 0; }
  .wand { display: inline-block; animation: wave 2.4s ease-in-out infinite; transform-origin: 20% 80%; }
  .spell {
    display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 16px; border-radius: 999px; background: var(--ica-bg);
    border: 2px solid var(--ica-border); transition: border-color .2s, box-shadow .2s;
  }
  .spell:focus-within { border-color: var(--wiz-a); box-shadow: 0 0 0 5px var(--wiz-glow); }
  .spell input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: 1.1rem; padding: 10px 0; }
  .orb { font-size: 1.3rem; }
  .spell:focus-within .orb { animation: wobble .6s; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 22px; }
  .chip {
    padding: 7px 14px; border-radius: 999px; border: 1px solid var(--ica-border); background: var(--ica-surface); color: var(--ica-fg);
    font: inherit; font-size: .92rem; cursor: pointer; animation: chip-in .4s both cubic-bezier(.3, 1.6, .5, 1);
    transition: transform .15s, border-color .15s, background .15s;
  }
  .chip:hover { transform: translateY(-2px) rotate(-1deg); border-color: var(--wiz-a); }
  .chip.active { background: linear-gradient(120deg, var(--wiz-a), var(--wiz-b)); color: #fff; border-color: transparent; }
  .chip.ghost { background: none; border-style: dashed; color: var(--ica-muted); }
  .chip:focus-visible { outline: 2px solid var(--wiz-a); outline-offset: 2px; }
  .notice { display: flex; align-items: center; gap: 12px; padding: 30px 4px; color: var(--ica-muted); font-size: 1.05rem; }
  .notice.error { color: var(--ica-danger); }
  .bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 8px; }
  .more { display: flex; justify-content: center; padding: 24px; }
  .intro { display: flex; gap: 18px; align-items: center; max-width: 720px; border-radius: 18px; }
  .intro p { margin: 0; }
  .intro .big { font-size: 2.6rem; }

  .basket {
    position: fixed; left: 12px; right: 12px; bottom: var(--dock); z-index: 10; transform: translateY(calc(100% + var(--dock) + 20px)); transition: transform .35s cubic-bezier(.3, 1.4, .5, 1);
    background: var(--ica-bg); border: 1px solid var(--ica-border); border-radius: 20px; box-shadow: 0 12px 40px rgb(0 0 0 / .18), 0 0 0 4px var(--wiz-glow);
  }
  .basket.open { transform: none; }
  .basket .inner { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; max-width: 1400px; margin: 0 auto; padding: 12px 16px; }
  .stack { position: relative; width: 84px; height: 52px; flex: none; }
  .stack img {
    position: absolute; top: 2px; left: calc(var(--i) * 8px); width: 48px; height: 48px; object-fit: cover; border-radius: 8px;
    border: 2px solid var(--ica-bg); transform: rotate(calc((var(--i) - 2) * 6deg)); z-index: calc(10 - var(--i)); box-shadow: 0 2px 6px rgb(0 0 0 / .2);
    animation: drop .4s cubic-bezier(.3, 1.6, .5, 1);
  }
  .count { min-width: 0; max-width: 360px; }
  .count .small { font-size: .82rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .name { display: flex; align-items: center; gap: 4px; }
  .name .ica-input { width: min(320px, 60vw); font-weight: 600; }
  .dice { border: 0; background: none; font-size: 1.4rem; cursor: pointer; padding: 4px; border-radius: 50%; transition: transform .4s; }
  .dice:hover { transform: rotate(180deg) scale(1.15); }
  .subtle { background: none; }
  .big { padding: 10px 22px; font-size: 1.02rem; }

  @keyframes wave { 0%, 60%, 100% { transform: rotate(0); } 70% { transform: rotate(-18deg); } 80% { transform: rotate(14deg); } 90% { transform: rotate(-8deg); } }
  @keyframes wobble { 30% { transform: scale(1.25) rotate(-12deg); } 60% { transform: scale(.95) rotate(8deg); } }
  @keyframes chip-in { from { opacity: 0; transform: translateY(8px) scale(.9); } }
  @keyframes drop { from { transform: translateY(-30px) rotate(0); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .wand, .chip, .stack img { animation: none; } }
  @media (max-width: 640px) {
    .basket { left: 6px; right: 6px; }
    .basket .inner { gap: 8px 10px; padding: 10px 12px; }
    .basket .grow { display: none; }
    .stack { width: 60px; height: 44px; }
    .stack img { width: 40px; height: 40px; left: calc(var(--i) * 5px); }
    .count { flex: 1; }
    .name { order: 5; width: 100%; }
    .name .ica-input { flex: 1; width: auto; }
    .big { order: 6; width: 100%; justify-content: center; }
  }
</style>
