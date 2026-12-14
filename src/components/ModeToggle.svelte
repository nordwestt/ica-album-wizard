<script lang="ts">
  import { mood, setMood } from "../lib/app.svelte.ts";
  import { MODE_COPY } from "../lib/suggestions.ts";

  let { onchange }: { onchange?: () => void } = $props();
  const flip = () => { setMood(mood.mode === "silly" ? "nice" : "silly"); onchange?.(); };
</script>

<button class="toggle" type="button" role="switch" aria-checked={mood.mode === "nice"}
  aria-label="Mood: {MODE_COPY[mood.mode].label}. Switch to {mood.mode === 'silly' ? 'Nice' : 'Silly'}" onclick={flip}>
  <span class="side" class:on={mood.mode === "silly"}>{MODE_COPY.silly.emoji} Silly</span>
  <span class="side" class:on={mood.mode === "nice"}>{MODE_COPY.nice.emoji} Nice</span>
  <span class="knob" aria-hidden="true"></span>
</button>

<style>
  .toggle {
    position: relative; display: inline-grid; grid-template-columns: 1fr 1fr; padding: 4px; border-radius: 999px;
    border: 1px solid var(--ica-border); background: var(--ica-surface); cursor: pointer; font: inherit; font-weight: 700;
    min-width: 230px; isolation: isolate;
  }
  .toggle:focus-visible { outline: 2px solid var(--wiz-a); outline-offset: 2px; }
  .side { padding: 8px 16px; border-radius: 999px; color: var(--ica-muted); transition: color .25s; white-space: nowrap; }
  .side.on { color: #fff; }
  .knob {
    position: absolute; z-index: -1; top: 4px; bottom: 4px; left: 4px; width: calc(50% - 4px); border-radius: 999px;
    background: linear-gradient(120deg, var(--wiz-a), var(--wiz-b)); box-shadow: 0 4px 14px var(--wiz-glow);
    transition: transform .35s cubic-bezier(.5, 1.6, .4, 1), background .35s;
  }
  .toggle[aria-checked="true"] .knob { transform: translateX(100%); }
  .toggle:active .knob { transform: scaleX(1.08); }
  .toggle[aria-checked="true"]:active .knob { transform: translateX(100%) scaleX(1.08); }
</style>
