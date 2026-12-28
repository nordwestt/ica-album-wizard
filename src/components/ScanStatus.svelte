<script lang="ts">
  import { fmt } from "../lib/dates.ts";
  import { library, rescan } from "../lib/library.svelte.ts";
</script>

{#if library.error}
  <div class="scan error" role="alert">
    <span><b>Reading your photos stopped.</b> {library.error}</span>
    <button class="ica-btn" type="button" onclick={() => rescan()}>Try again</button>
  </div>
{:else if library.phase !== "done"}
  <div class="scan" role="status">
    <span class="ica-spinner" aria-hidden="true"></span>
    <span>
      {#if library.phase === "albums"}Comparing with the albums you already have…
      {:else if library.phase === "themes"}Looking at what's in the photos to name events…
      {:else if library.reached !== null}Reading your library: {library.count.toLocaleString("en")} photos, back to {fmt(library.reached, { month: "long", year: "numeric" })}. Ideas appear as they're found.
      {:else}Reading your library…{/if}
    </span>
  </div>
{/if}

<style>
  .scan { display: flex; align-items: center; gap: 12px; padding: 10px 16px; margin-bottom: 18px; border-radius: 14px; background: var(--ica-surface); border: 1px solid var(--ica-border); font-size: .93rem; font-variant-numeric: tabular-nums; }
  .ica-spinner { width: 18px; height: 18px; flex: none; }
  .error { justify-content: space-between; flex-wrap: wrap; border-color: var(--ica-danger); }
</style>
