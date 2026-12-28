<script lang="ts">
  import { albumRole, type Album } from "@immich-community-apps/sdk";
  import { onMount } from "svelte";
  import { ctx, mood, navigate } from "../lib/app.svelte.ts";
  import { wizardAlbums, type WizardMeta } from "../lib/immich.ts";
  import { describeError } from "../lib/errors.ts";
  import { KINDS } from "../lib/events.ts";

  const c = ctx();
  let albums = $state<Album[] | null>(null);
  let meta = $state(new Map<string, WizardMeta>());
  let error = $state<string | null>(null);
  let filter = $state<"all" | "wizard">("all");
  let text = $state("");

  const greetings = {
    silly: ["Ready to make some mischief?", "Which chaos shall we archive today?", "The cats aren't going to put themselves in albums."],
    nice: ["What shall we gather today?", "A little calm, neatly collected.", "Your loveliest moments, one spell away."],
  };
  const greeting = greetings[mood.mode][Math.floor(Math.random() * 3)];

  onMount(() => {
    Promise.all([c.immich.albums.list(), wizardAlbums(c).catch(() => new Map<string, WizardMeta>())])
      .then(([a, m]) => {
        const when = (x: Album) => x.updatedAt ?? x.createdAt;
        albums = a.sort((x, y) => when(y).localeCompare(when(x)));
        meta = m;
      })
      .catch((e) => (error = describeError(e)));
  });

  const badge = (m: WizardMeta) =>
    m.kind === "period" ? "📅 Period" : m.kind ? `${KINDS[m.kind].icon} ${KINDS[m.kind].label}` : `${m.mode === "nice" ? "🌸" : "🤪"} wizard`;

  const wizardCount = $derived(albums?.filter((a) => meta.has(a.id)).length ?? 0);
  const shown = $derived(
    (albums ?? [])
      .filter((a) => filter === "all" || meta.has(a.id))
      .filter((a) => !text.trim() || a.albumName.toLowerCase().includes(text.trim().toLowerCase())),
  );
</script>

<div class="ica-page">
  <header class="top">
    <div>
      <h1><span class="hat" aria-hidden="true">🧙</span> Album <span class="grad">Wizard</span></h1>
      <p class="ica-muted sub">{greeting}</p>
    </div>
    <button class="ica-btn magic big" type="button" onclick={() => navigate("/")}>✨ New album</button>
  </header>

  {#if error}
    <div class="ica-card oops">😵 {error}</div>
  {:else if !albums}
    <div class="grid">
      {#each Array(6) as _, i (i)}<div class="card skeleton" aria-hidden="true"><div class="thumb"></div><div class="line"></div></div>{/each}
    </div>
  {:else}
    {#if albums.length > 0}
      <div class="filters">
        <div class="seg" role="group" aria-label="Filter albums">
          <button type="button" aria-pressed={filter === "all"} onclick={() => (filter = "all")}>All albums <span class="n">{albums.length}</span></button>
          <button type="button" aria-pressed={filter === "wizard"} onclick={() => (filter = "wizard")}>🪄 Made with the wizard <span class="n">{wizardCount}</span></button>
        </div>
        {#if albums.length > 8}
          <input class="ica-input find" type="search" placeholder="Find an album…" aria-label="Find an album" bind:value={text} />
        {/if}
      </div>
    {/if}

    <div class="grid">
      {#if !text.trim()}
        <button class="card new" type="button" onclick={() => navigate("/")}>
          <span class="plus" aria-hidden="true"><span class="w">🪄</span></span>
          <b>Conjure a new album</b>
          <span class="ica-muted small">from ideas, a period or a search</span>
        </button>
      {/if}
      {#each shown as a, i (a.id)}
        {@const m = meta.get(a.id)}
        <button class="card" type="button" style:animation-delay="{Math.min(i, 20) * 40}ms" onclick={() => navigate(`/album/${a.id}`)}>
          <div class="thumb">
            {#if a.albumThumbnailAssetId}
              <img src={c.immich.assets.thumbnailUrl(a.albumThumbnailAssetId, "preview")} alt="" loading="lazy" />
            {:else}
              <span class="ph" aria-hidden="true">📭</span>
            {/if}
            {#if m}<span class="badge" title="Made with Album Wizard">{badge(m)}</span>{/if}
          </div>
          <div class="meta">
            <b class="name">{a.albumName}</b>
            <span class="ica-muted small">{a.assetCount} photo{a.assetCount === 1 ? "" : "s"}{#if m?.queries[0]}{" "}· “{m.queries[0]}”{/if}{#if albumRole(a, c.user.id) !== "owner"}{" "}· shared by {a.owner?.name ?? "someone"}{/if}</span>
          </div>
        </button>
      {/each}
    </div>

    {#if albums.length === 0}
      <p class="ica-muted empty">No albums yet. Tap the card above and let's make your first one. ✨</p>
    {:else if !shown.length}
      <p class="ica-muted empty">{filter === "wizard" && !text ? "No wizard-made albums yet. Time to conjure one!" : "No albums match that."}</p>
    {/if}
  {/if}
</div>

<style>
  .top { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; margin: 6px 0 22px; }
  h1 { font-size: clamp(1.8rem, 3.6vw, 2.6rem); margin-bottom: .15em; }
  .sub { margin: 0; }
  .hat { display: inline-block; animation: bob 3s ease-in-out infinite; }
  .big { padding: 11px 24px; font-size: 1.05rem; }
  .filters { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
  .seg { display: inline-flex; padding: 4px; border-radius: 999px; background: var(--ica-surface); border: 1px solid var(--ica-border); }
  .seg button { border: 0; background: none; color: var(--ica-muted); font: inherit; font-weight: 600; padding: 7px 14px; border-radius: 999px; cursor: pointer; }
  .seg button[aria-pressed="true"] { background: var(--ica-bg); color: var(--ica-fg); box-shadow: 0 1px 4px rgb(0 0 0 / .12); }
  .n { font-size: .78rem; padding: 1px 7px; margin-left: 4px; border-radius: 999px; background: var(--ica-border); }
  .find { width: 240px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 18px; }
  .card {
    all: unset; box-sizing: border-box; display: flex; flex-direction: column; gap: 10px; cursor: pointer; border-radius: 18px; padding: 8px;
    transition: transform .2s cubic-bezier(.3, 1.5, .5, 1), background .2s; animation: rise .45s both cubic-bezier(.3, 1.4, .5, 1);
  }
  .card:hover { transform: translateY(-4px) rotate(-.6deg); background: var(--ica-surface); }
  .card:focus-visible { outline: 3px solid var(--wiz-a); outline-offset: 2px; }
  .thumb { position: relative; aspect-ratio: 1; border-radius: 14px; overflow: hidden; background: var(--ica-surface); display: grid; place-items: center; }
  .thumb img { width: 100%; height: 100%; object-fit: cover; transition: transform .3s; }
  .card:hover .thumb img { transform: scale(1.05); }
  .ph { font-size: 2.6rem; opacity: .6; }
  .badge { position: absolute; top: 8px; left: 8px; padding: 3px 9px; border-radius: 999px; font-size: .75rem; font-weight: 700; color: #fff; background: rgb(0 0 0 / .55); backdrop-filter: blur(4px); }
  .meta { display: flex; flex-direction: column; padding: 0 4px; min-width: 0; }
  .name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .small { font-size: .85rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .new { align-items: center; justify-content: center; text-align: center; border: 2px dashed var(--ica-border); min-height: 240px; }
  .new:hover { border-color: var(--wiz-a); background: var(--ica-surface); }
  .plus {
    width: 76px; height: 76px; border-radius: 50%; display: grid; place-items: center; font-size: 2.1rem; margin-bottom: 4px;
    background: linear-gradient(135deg, var(--wiz-a), var(--wiz-b)); box-shadow: 0 8px 24px var(--wiz-glow); transition: transform .3s cubic-bezier(.3, 1.8, .5, 1);
  }
  .new:hover .plus { transform: scale(1.1) rotate(-12deg); }
  .new:hover .w { animation: sparkle .8s; }
  .skeleton { cursor: default; animation: pulse 1.2s ease-in-out infinite alternate; }
  .skeleton .line { height: 14px; width: 70%; border-radius: 6px; background: var(--ica-surface); margin: 0 4px; }
  .empty { text-align: center; padding: 30px; }
  .oops { color: var(--ica-danger); }
  @keyframes rise { from { opacity: 0; transform: translateY(14px) scale(.97); } }
  @keyframes bob { 50% { transform: translateY(-4px) rotate(-6deg); } }
  @keyframes sparkle { 30% { transform: scale(1.3) rotate(20deg); } 60% { transform: scale(.9) rotate(-10deg); } }
  @keyframes pulse { to { opacity: .5; } }
  @media (prefers-reduced-motion: reduce) { .card, .hat { animation: none; } }
</style>
