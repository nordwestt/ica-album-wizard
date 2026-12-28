<script lang="ts">
  import { ctx, navigate } from "../lib/app.svelte.ts";
  import { rangeLabel } from "../lib/dates.ts";
  import { KINDS, type Suggestion } from "../lib/events.ts";
  import { ideaPath } from "../lib/paths.ts";

  let { idea, large = false, selecting = false, selected = false, onselect, ondismiss }: { idea: Suggestion; large?: boolean; selecting?: boolean; selected?: boolean; onselect: () => void; ondismiss: () => void } = $props();
  const kind = $derived(KINDS[idea.kind]);
  const url = (id: string, big: boolean) => ctx().immich.assets.thumbnailUrl(id, big ? "preview" : "thumbnail");
  const where = $derived(idea.places.filter((p) => !idea.title.includes(p)).slice(0, 3));
</script>

<article class="card" class:large class:selecting class:selected style:--k={kind.color}>
  <button class="open" type="button" aria-pressed={selecting ? selected : undefined} onclick={() => (selecting ? onselect() : navigate(ideaPath(idea.key)))}>
    <span class="pics" class:one={idea.cover.length < 3}>
      {#each idea.cover.length < 3 ? idea.cover.slice(0, 1) : idea.cover as id, i (id)}
        <img src={url(id, i === 0 && large)} alt="" loading="lazy" decoding="async" onerror={(e) => ((e.currentTarget as HTMLImageElement).style.visibility = "hidden")} />
      {/each}
      <span class="kind">{idea.icon} {kind.label}</span>
    </span>
    <span class="text">
      <b class="title">{idea.title}</b>
      <span class="facts">
        {#if idea.grow}<span class="grow">+{idea.grow.missing.length} photos for your album “{idea.grow.albumName}”</span>
        {:else}{idea.scattered ? `${new Date(idea.from * 864e5).getUTCFullYear()}–${new Date(idea.to * 864e5).getUTCFullYear()}` : rangeLabel(idea.from, idea.to)} · {idea.ids.length.toLocaleString("en")} photos{/if}
      </span>
      <span class="why">{idea.why}{#if where.length}. {where.join(", ")}{/if}{#if idea.people.length && !idea.people.some((p) => idea.title.includes(p))}. With {idea.people.slice(0, 3).join(", ")}{/if}</span>
    </span>
  </button>
  <button class="pick" type="button" aria-pressed={selected} aria-label="Combine “{idea.title}” with other ideas" title="Combine with other ideas" onclick={onselect}>{selected ? "✓" : "＋"}{#if !selecting}<span>Combine</span>{/if}</button>
  <button class="x" type="button" aria-label="Hide the idea “{idea.title}”" title="Not interested" onclick={ondismiss}>✕</button>
</article>

<style>
  .card { position: relative; border-radius: 18px; background: var(--ica-surface); border: 1px solid var(--ica-border); overflow: hidden; transition: transform .18s, box-shadow .18s, border-color .18s; }
  .card:hover, .card:focus-within { transform: translateY(-3px); box-shadow: 0 10px 28px rgb(0 0 0 / .13); border-color: color-mix(in srgb, var(--k) 55%, var(--ica-border)); }
  .open { all: unset; box-sizing: border-box; display: flex; flex-direction: column; width: 100%; height: 100%; cursor: pointer; }
  .open:focus-visible { outline: 3px solid var(--k); outline-offset: -3px; border-radius: 18px; }
  .pics { position: relative; display: grid; grid-template: 1fr 1fr / 2fr 1fr; gap: 3px; aspect-ratio: 16 / 9; background: color-mix(in srgb, var(--k) 12%, var(--ica-surface)); }
  .pics img { width: 100%; height: 100%; object-fit: cover; display: block; min-height: 0; min-width: 0; }
  .pics img:first-child { grid-row: 1 / 3; }
  .pics.one { grid-template: 1fr / 1fr; }
  .pics.one img { grid-row: 1; }
  .kind { position: absolute; left: 10px; bottom: 10px; }
  .text { display: flex; flex-direction: column; gap: 3px; padding: 12px 14px 14px; min-width: 0; }
  .title { font-size: 1.06rem; line-height: 1.3; text-wrap: balance; }
  .large .title { font-size: 1.25rem; }
  .facts { font-size: .9rem; font-variant-numeric: tabular-nums; }
  .grow { font-weight: 700; color: var(--ica-success); }
  .why { font-size: .86rem; color: var(--ica-muted); }
  .x {
    position: absolute; top: 8px; right: 8px; width: 32px; height: 32px; border-radius: 50%; border: 0; cursor: pointer; font-size: .85rem;
    background: rgb(0 0 0 / .55); color: #fff; opacity: 0; transition: opacity .15s;
  }
  .card:hover .x, .x:focus-visible { opacity: 1; }
  .pick {
    position: absolute; top: 8px; left: 8px; height: 32px; min-width: 32px; padding: 0 10px; border-radius: 999px; border: 0; cursor: pointer; font: inherit; font-size: .84rem; font-weight: 700;
    background: rgb(0 0 0 / .6); color: #fff; opacity: 0; transition: opacity .15s; display: inline-flex; align-items: center; gap: 5px;
  }
  .card:hover .pick, .pick:focus-visible, .selecting .pick { opacity: 1; }
  .pick:hover { background: rgb(0 0 0 / .8); }
  .selected, .selected:hover { border-color: var(--wiz-a); box-shadow: 0 0 0 3px var(--wiz-a); }
  .selected .pick { background: var(--wiz-a); }
  .selecting .x { display: none; }
  .x:hover { background: rgb(0 0 0 / .8); }
  @media (hover: none) { .x, .pick { opacity: .85; } }
  @media (prefers-reduced-motion: reduce) { .card { transition: none; } .card:hover { transform: none; } }
</style>
