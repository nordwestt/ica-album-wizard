<script lang="ts">
  import { navigate } from "../lib/app.svelte.ts";
  let { current }: { current: string } = $props();
  const tabs = [
    { id: "ideas", icon: "✨", label: "Ideas", path: "/" }, { id: "calendar", icon: "📅", label: "Calendar", path: "/calendar" },
    { id: "wizard", icon: "🔮", label: "Search", path: "/new" }, { id: "gallery", icon: "🖼️", label: "My albums", path: "/albums" },
  ];
</script>

<nav aria-label="Album Wizard">
  {#each tabs as t (t.id)}
    <button type="button" aria-current={t.id === current ? "page" : undefined} onclick={() => t.id !== current && navigate(t.path)}><span aria-hidden="true">{t.icon}</span> {t.label}</button>
  {/each}
</nav>

<style>
  nav { display: flex; gap: 4px; max-width: 1400px; margin: 0 auto; padding: 10px 16px 0; overflow-x: auto; scrollbar-width: none; }
  button { border: 0; background: none; color: var(--ica-muted); font: inherit; font-weight: 700; padding: 8px 12px; border-radius: 999px; cursor: pointer; white-space: nowrap; }
  button:hover { color: var(--ica-fg); background: var(--ica-surface); }
  button[aria-current] { color: var(--ica-fg); background: var(--ica-surface); }
  button:focus-visible { outline: 2px solid var(--wiz-a); outline-offset: -2px; }
  @media (max-width: 480px) { nav { padding: 8px 8px 0; gap: 0; } button { padding: 7px 9px; font-size: .9rem; } button span { display: none; } }
</style>
