<script lang="ts">
  import type { Asset } from "@immich-community-apps/sdk";
  import type { Snippet } from "svelte";
  import { ctx } from "../lib/app.svelte.ts";

  let { asset, selected = false, disabled = false, badge, selectable = true, onselect, extra, delay = 0 }: {
    asset: Asset; selected?: boolean; disabled?: boolean; badge?: string; selectable?: boolean;
    onselect?: (e: MouseEvent) => void; extra?: Snippet; delay?: number;
  } = $props();

  const label = $derived((asset.exifInfo?.description as string) || asset.originalFileName);
  let failed = $state(false);
</script>

<div class="tile" class:selected class:disabled style:animation-delay="{delay}ms">
  <button type="button" class="hit" aria-pressed={selectable ? selected : undefined} title={label} {disabled}
    onclick={(e) => selectable && !disabled && onselect?.(e)}>
    {#if failed}
      <span class="ph" aria-hidden="true">🖼️</span>
    {:else}
      <img src={ctx().immich.assets.thumbnailUrl(asset.id)} alt={label} loading="lazy" decoding="async" onerror={() => (failed = true)} />
    {/if}
    {#if selectable && !disabled}<span class="check" aria-hidden="true">✓</span>{/if}
    {#if badge}<span class="badge">{badge}</span>{/if}
  </button>
  {@render extra?.()}
</div>

<style>
  .tile { position: relative; aspect-ratio: 1; border-radius: 10px; overflow: hidden; background: var(--ica-surface); animation: pop-in .35s both cubic-bezier(.3, 1.5, .5, 1); }
  .hit { all: unset; display: block; width: 100%; height: 100%; cursor: pointer; position: relative; }
  .hit:focus-visible { outline: 3px solid var(--wiz-a); outline-offset: -3px; border-radius: 10px; }
  img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .2s cubic-bezier(.3, 1.4, .5, 1), border-radius .2s; }
  .hit:hover img { transform: scale(1.04); }
  .ph { display: grid; place-items: center; height: 100%; font-size: 2rem; opacity: .5; }
  .selected .hit::after { content: ""; position: absolute; inset: 0; border: 4px solid var(--wiz-a); border-radius: 10px; pointer-events: none; }
  .selected img { transform: scale(.88) rotate(-1.5deg); border-radius: 8px; }
  .selected .hit:hover img { transform: scale(.9) rotate(-1.5deg); }
  .check {
    position: absolute; top: 8px; left: 8px; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center;
    background: rgb(0 0 0 / .3); border: 2px solid #fff; color: transparent; font-weight: 900; font-size: 14px;
    opacity: 0; transform: scale(.6); transition: opacity .15s, transform .25s cubic-bezier(.3, 1.8, .5, 1);
  }
  .hit:hover .check, .hit:focus-visible .check { opacity: 1; transform: scale(1); }
  .selected .check { opacity: 1; transform: scale(1); background: linear-gradient(120deg, var(--wiz-a), var(--wiz-b)); color: #fff; border-color: transparent; }
  .disabled img { filter: grayscale(.7) brightness(.75); }
  .disabled .hit { cursor: default; }
  .badge {
    position: absolute; left: 8px; bottom: 8px; padding: 2px 8px; border-radius: 999px; font-size: .75rem; font-weight: 700;
    background: rgb(0 0 0 / .6); color: #fff;
  }
  @keyframes pop-in { from { opacity: 0; transform: scale(.85); } }
  @media (prefers-reduced-motion: reduce) { .tile { animation: none; } }
</style>
