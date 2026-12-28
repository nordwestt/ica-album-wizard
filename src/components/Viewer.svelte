<script lang="ts">
  import { ctx } from "../lib/app.svelte.ts";
  import { fmt } from "../lib/dates.ts";
  import { personName } from "../lib/library.svelte.ts";
  import type { Photo } from "../lib/events.ts";

  let { photos, index = $bindable(), included, locked, coverId, ontoggle, oncover, onclose }: {
    photos: Photo[]; index: number; included: (p: Photo) => boolean; locked: (p: Photo) => boolean; coverId: string | null;
    ontoggle: (p: Photo) => void; oncover: (p: Photo) => void; onclose: () => void;
  } = $props();
  const p = $derived(photos[index]);
  const who = $derived(p?.people.map(personName).filter(Boolean).join(", ") ?? "");
  const url = (id: string) => ctx().immich.assets.thumbnailUrl(id, "preview");
  const go = (by: number) => { index = Math.min(photos.length - 1, Math.max(0, index + by)); };
  let box = $state<HTMLElement>();
  $effect(() => { const before = document.activeElement as HTMLElement | null; box?.focus(); return () => before?.focus(); });
  function key(e: KeyboardEvent) {
    if (!p) return;
    if (e.key === "Escape") onclose();
    else if (e.key === "ArrowLeft") go(-1);
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === " " && (e.target as HTMLElement).tagName !== "BUTTON") { if (!locked(p)) ontoggle(p); }
    else return;
    e.preventDefault();
  }
</script>

<!-- On the window: a button that gets disabled drops the focus out of the dialog. -->
<svelte:window onkeydown={key} />

{#if p}
  <div class="viewer" bind:this={box} role="dialog" aria-modal="true" aria-label={p.name} tabindex="-1">
    <div class="topbar">
      <span>{fmt(p.day, { weekday: "short", day: "numeric", month: "long", year: "numeric" })} · {new Date(p.t).toISOString().slice(11, 16)}{#if p.city}{" "}· {p.city}{/if}{#if who}{" "}· {who}{/if}</span>
      <div class="actions">
        {#if locked(p)}<span>Already in the album</span>
        {:else}<button class="main" class:in={included(p)} type="button" onclick={() => ontoggle(p)}>{included(p) ? "✓ In the album" : "Add to the album"}</button>{/if}
        <button type="button" disabled={p.id === coverId} onclick={() => oncover(p)}>{p.id === coverId ? "★ Cover photo" : "☆ Use as cover"}</button>
        <span class="pos">{index + 1} / {photos.length}</span>
      </div>
      <button type="button" aria-label="Close" onclick={onclose}>✕</button>
    </div>
    <div class="stage">
      <button class="side" type="button" aria-label="Previous photo" disabled={index === 0} onclick={() => go(-1)}>‹</button>
      {#key p.id}<img src={url(p.id)} alt={p.name} />{/key}
      <button class="side" type="button" aria-label="Next photo" disabled={index === photos.length - 1} onclick={() => go(1)}>›</button>
    </div>
    {#if photos[index + 1]}<link rel="preload" as="image" href={url(photos[index + 1]!.id)} />{/if}
  </div>
{/if}

<style>
  .viewer { position: fixed; inset: 0; z-index: 50; background: rgb(12 13 17 / .96); color: #fff; display: grid; grid-template-rows: auto minmax(0, 1fr); padding-bottom: 12px; outline: none; }
  .topbar, .actions { display: flex; align-items: center; gap: 10px 14px; flex-wrap: wrap; }
  .topbar { padding: 12px 18px; }
  .actions { margin-left: auto; }
  .stage { display: grid; grid-template-columns: 60px minmax(0, 1fr) 60px; align-items: center; min-height: 0; }
  .stage img { width: 100%; height: 100%; object-fit: contain; min-height: 0; }
  button { border: 1px solid rgb(255 255 255 / .3); background: rgb(255 255 255 / .08); color: #fff; font: inherit; font-weight: 600; padding: 8px 16px; border-radius: 999px; cursor: pointer; }
  button:hover:not(:disabled) { background: rgb(255 255 255 / .2); }
  button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  button:disabled { opacity: .4; cursor: default; }
  .side { border: 0; background: none; font-size: 2.4rem; height: 100%; padding: 0; border-radius: 0; }
  .main.in { background: var(--wiz-a); border-color: transparent; }
  .pos { opacity: .7; font-variant-numeric: tabular-nums; }
</style>
