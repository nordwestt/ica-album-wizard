<script lang="ts">
  import { albumRole, type Album, type Asset } from "@immich-community-apps/sdk";
  import { SvelteSet } from "svelte/reactivity";
  import { onMount } from "svelte";
  import { ctx, navigate } from "../lib/app.svelte.ts";
  import { metaKey, type WizardMeta } from "../lib/immich.ts";
  import { describeError } from "../lib/errors.ts";
  import { noteAlbum, noteRemoved } from "../lib/library.svelte.ts";
  import PhotoTile from "../components/PhotoTile.svelte";

  let { id }: { id: string } = $props();
  const PAGE_SIZE = 120;
  const c = ctx();

  let album = $state<Album | null>(null);
  let meta = $state<WizardMeta | null>(null);
  let photos = $state<Asset[]>([]);
  let nextPage = $state<string | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);

  let name = $state("");
  let description = $state("");
  let saving = $state<"" | "name" | "description">("");
  let savedFlash = $state(false);

  let selecting = $state(false);
  const selected = new SvelteSet<string>();
  let lastClicked = -1;

  const canOpenInImmich = !!c.host.immichPublicUrl;
  const granted = (p: string) => c.permissions.immich.includes(p);
  // Owners can do everything; editors of a shared album can add and remove photos; viewers can only look.
  const role = $derived(album ? albumRole(album, c.user.id) : null);
  const canEdit = $derived(role === "owner" && granted("album.update"));
  const canAdd = $derived((role === "owner" || role === "editor") && granted("albumAsset.create"));
  const canRemove = $derived((role === "owner" || role === "editor") && granted("albumAsset.delete"));

  onMount(() => {
    void load();
    return () => c.ui.setTitle(null);
  });

  async function load() {
    loading = true;
    try {
      const [a, m, page] = await Promise.all([
        c.immich.albums.get(id),
        c.storage.get<WizardMeta>(metaKey(id)).catch(() => undefined),
        c.immich.albums.assets(id, { page: 1, size: PAGE_SIZE }),
      ]);
      album = a;
      name = a.albumName;
      description = a.description ?? "";
      meta = m ?? null;
      photos = page.items;
      nextPage = page.nextPage;
      c.ui.setTitle(a.albumName);
    } catch (e) {
      error = describeError(e);
    } finally {
      loading = false;
    }
  }

  async function loadMore() {
    if (!nextPage || loading) return;
    loading = true;
    try {
      const page = await c.immich.albums.assets(id, { page: Number(nextPage), size: PAGE_SIZE });
      photos = [...photos, ...page.items];
      nextPage = page.nextPage;
    } catch (e) {
      c.ui.toast(describeError(e), { type: "error" });
    } finally {
      loading = false;
    }
  }

  async function save(field: "name" | "description") {
    if (!album) return;
    const value = field === "name" ? name.trim() : description.trim();
    const current = field === "name" ? album.albumName : (album.description ?? "");
    if (value === current) return;
    if (field === "name" && !value) { name = album.albumName; return; }
    saving = field;
    try {
      const updated = await c.immich.albums.update(id, field === "name" ? { albumName: value } : { description: value });
      album = { ...album, ...updated, albumName: updated.albumName ?? value, description: updated.description ?? value };
      if (field === "name") { c.ui.setTitle(album.albumName); noteAlbum(id, album.albumName, []); }
      savedFlash = true;
      setTimeout(() => (savedFlash = false), 1400);
    } catch (e) {
      c.ui.toast(describeError(e), { type: "error" });
      if (field === "name") name = album.albumName;
      else description = album.description ?? "";
    } finally {
      saving = "";
    }
  }

  async function makeCover(asset: Asset) {
    if (!album) return;
    try {
      await c.immich.albums.update(id, { albumThumbnailAssetId: asset.id });
      album = { ...album, albumThumbnailAssetId: asset.id };
      c.ui.toast("New cover photo set 🖼️", { type: "success" });
    } catch (e) {
      c.ui.toast(describeError(e), { type: "error" });
    }
  }

  function toggle(a: Asset, index: number, e: MouseEvent) {
    if (e.shiftKey && lastClicked >= 0) {
      const [from, to] = [Math.min(lastClicked, index), Math.max(lastClicked, index)];
      const on = !selected.has(a.id);
      for (const p of photos.slice(from, to + 1)) on ? selected.add(p.id) : selected.delete(p.id);
    } else if (selected.has(a.id)) selected.delete(a.id);
    else selected.add(a.id);
    lastClicked = index;
  }

  function stopSelecting() {
    selecting = false;
    selected.clear();
    lastClicked = -1;
  }

  async function removeSelected() {
    const ids = [...selected];
    const n = ids.length;
    const ok = await c.ui.confirm({
      title: `Remove ${n} photo${n === 1 ? "" : "s"} from “${album?.albumName}”?`,
      message: "They stay in your library. Only the album changes.",
      confirmText: "Remove", danger: true,
    });
    if (!ok) return;
    try {
      const res = await c.immich.albums.removeAssets(id, ids);
      const gone = new Set(res.filter((r) => r.success).map((r) => r.id));
      noteRemoved(id, [...gone]);
      photos = photos.filter((p) => !gone.has(p.id));
      if (album) album = { ...album, assetCount: Math.max(0, album.assetCount - gone.size), albumThumbnailAssetId: gone.has(album.albumThumbnailAssetId ?? "") ? (photos[0]?.id ?? null) : album.albumThumbnailAssetId };
      c.ui.toast(`Removed ${gone.size} photo${gone.size === 1 ? "" : "s"}`, { type: "success" });
      stopSelecting();
    } catch (e) {
      c.ui.toast(describeError(e), { type: "error" });
    }
  }

  const autosize = (el: HTMLTextAreaElement) => {
    const fit = () => { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; };
    fit();
    el.addEventListener("input", fit);
    return { destroy: () => el.removeEventListener("input", fit) };
  };
</script>

<div class="ica-page page">
  <nav class="crumbs"><button class="link" type="button" onclick={() => navigate("/albums")}>← My albums</button></nav>

  {#if error}
    <div class="ica-card oops">
      <div class="big" aria-hidden="true">🫥</div>
      <p>{error}</p>
      <button class="ica-btn" type="button" onclick={() => navigate("/albums")}>Back to albums</button>
    </div>
  {:else if !album}
    <div class="loading"><div class="ica-spinner"></div></div>
  {:else}
    <header class="hero">
      <div class="cover" aria-hidden="true">
        {#if album.albumThumbnailAssetId}
          {#key album.albumThumbnailAssetId}<img src={c.immich.assets.thumbnailUrl(album.albumThumbnailAssetId, "preview")} alt="" />{/key}
        {:else}<span>{meta?.mode === "nice" ? "🌸" : "🪄"}</span>{/if}
      </div>
      <div class="info">
        <input class="title" aria-label="Album name" bind:value={name} disabled={!canEdit} maxlength="200"
          onchange={() => save("name")} onkeydown={(e) => { if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur(); if (e.key === "Escape") { name = album!.albumName; (e.currentTarget as HTMLInputElement).blur(); } }} />
        <textarea class="desc" aria-label="Album description" placeholder={canEdit ? "Add a description…" : ""} rows="1" bind:value={description} disabled={!canEdit}
          use:autosize onchange={() => save("description")}></textarea>
        <div class="facts ica-muted">
          <span>{album.assetCount} photo{album.assetCount === 1 ? "" : "s"}</span>
          <span>·</span><span>created {new Date(album.createdAt).toLocaleDateString()}</span>
          {#if role === "editor" || role === "viewer"}<span>·</span><span>shared by {album.owner?.name ?? "someone"}{role === "viewer" ? " (view only)" : ""}</span>{/if}
          {#if saving}<span class="saving">· saving…</span>{:else if savedFlash}<span class="saved">· saved ✓</span>{/if}
        </div>
        {#if meta?.queries.length}
          <div class="spells">
            <span class="ica-muted small">Spells used:</span>
            {#each meta.queries as q (q)}
              <button type="button" class="chip" title="Find more “{q}”" disabled={!canAdd} onclick={() => navigate(`/album/${id}/add/${encodeURIComponent(q)}`)}>{q}</button>
            {/each}
          </div>
        {/if}
        <div class="actions">
          {#if canAdd}
            <button class="ica-btn magic" type="button" onclick={() => navigate(`/album/${id}/add`)}>✨ Add photos</button>
          {/if}
          {#if photos.length && canRemove}
            <button class="ica-btn" type="button" aria-pressed={selecting} onclick={() => (selecting ? stopSelecting() : (selecting = true))}>{selecting ? "Done" : "Select to remove"}</button>
          {/if}
          {#if canOpenInImmich}
            <button class="ica-btn" type="button" onclick={() => c.ui.openInImmich("album", id)}>Open in Immich ↗</button>
          {/if}
        </div>
      </div>
    </header>

    {#if !photos.length && !loading}
      <div class="ica-card empty">
        <div class="big" aria-hidden="true">🫙</div>
        {#if canAdd}
          <p>This album is empty. Time for some magic!</p>
          <button class="ica-btn magic" type="button" onclick={() => navigate(`/album/${id}/add`)}>✨ Add photos</button>
        {:else}
          <p>This album is empty.</p>
        {/if}
      </div>
    {:else}
      {#if selecting}
        <p class="ica-muted hint">Click photos to remove them from the album (shift-click for a range).</p>
      {:else if canEdit}
        <p class="ica-muted hint">Hover a photo and tap ★ to make it the cover.</p>
      {/if}
      <div class="grid">
        {#each photos as a, i (a.id)}
          <PhotoTile asset={a} selectable={selecting} selected={selected.has(a.id)} delay={Math.min(i, 30) * 10}
            badge={a.id === album.albumThumbnailAssetId ? "★ Cover" : undefined} onselect={(e) => toggle(a, i, e)}>
            {#snippet extra()}
              {#if !selecting && canEdit && a.id !== album!.albumThumbnailAssetId}
                <button class="star" type="button" title="Make cover photo" aria-label="Make this the cover photo" onclick={() => makeCover(a)}>★</button>
              {/if}
            {/snippet}
          </PhotoTile>
        {/each}
      </div>
      {#if nextPage}
        <div class="more"><button class="ica-btn" type="button" disabled={loading} onclick={loadMore}>{loading ? "Loading…" : "Show more"}</button></div>
      {/if}
    {/if}
  {/if}
</div>

<div class="removebar" class:open={selecting && selected.size > 0}>
  <b>{selected.size} selected</b>
  <span class="grow"></span>
  <button class="ica-btn" type="button" onclick={() => selected.clear()} tabindex={selected.size ? 0 : -1}>Clear</button>
  <button class="ica-btn danger" type="button" onclick={removeSelected} tabindex={selected.size ? 0 : -1}>Remove from album</button>
</div>

<style>
  .page { padding-bottom: 120px; }
  .loading { display: grid; place-items: center; padding: 80px; }
  .hero { display: flex; gap: 24px; align-items: flex-start; margin: 8px 0 22px; flex-wrap: wrap; }
  .cover {
    width: 180px; aspect-ratio: 1; border-radius: 22px; overflow: hidden; flex: none; display: grid; place-items: center; font-size: 4rem;
    background: linear-gradient(135deg, var(--wiz-a), var(--wiz-b)); box-shadow: 0 10px 30px var(--wiz-glow); transform: rotate(-2deg);
  }
  .cover img { width: 100%; height: 100%; object-fit: cover; animation: fade .4s; }
  .info { flex: 1; min-width: 260px; display: flex; flex-direction: column; gap: 6px; }
  .title, .desc { font: inherit; color: inherit; background: none; border: 2px solid transparent; border-radius: 10px; padding: 4px 8px; margin-left: -10px; width: 100%; }
  .title { font-size: clamp(1.6rem, 3vw, 2.3rem); font-weight: 800; }
  .desc { resize: none; overflow: hidden; color: var(--ica-muted); }
  .title:hover:not(:disabled), .desc:hover:not(:disabled) { border-color: var(--ica-border); }
  .title:focus, .desc:focus { outline: none; border-color: var(--wiz-a); background: var(--ica-bg); box-shadow: 0 0 0 4px var(--wiz-glow); }
  .facts { display: flex; gap: 6px; flex-wrap: wrap; font-size: .9rem; }
  .saved { color: var(--ica-success); animation: fade .2s; }
  .spells { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 4px; }
  .chip { padding: 3px 12px; border-radius: 999px; border: 1px solid var(--ica-border); background: var(--ica-surface); color: inherit; font: inherit; font-size: .85rem; cursor: pointer; }
  .chip:hover:not(:disabled) { border-color: var(--wiz-a); }
  .chip:disabled { cursor: default; opacity: .7; }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
  .hint { font-size: .88rem; margin: 0 0 10px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 8px; }
  .more { display: flex; justify-content: center; padding: 24px; }
  .star {
    position: absolute; top: 8px; right: 8px; width: 32px; height: 32px; border-radius: 50%; border: 0; cursor: pointer; font-size: 1rem;
    background: rgb(0 0 0 / .55); color: #ffd24a; opacity: 0; transform: scale(.6) rotate(-30deg); transition: opacity .15s, transform .25s cubic-bezier(.3, 1.8, .5, 1);
  }
  :global(.tile:hover) .star, .star:focus-visible { opacity: 1; transform: none; }
  .star:hover { transform: scale(1.15) rotate(15deg); }
  .empty, .oops { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 40px; text-align: center; border-radius: 18px; }
  .big { font-size: 3rem; }
  .small { font-size: .85rem; }
  .removebar {
    position: fixed; left: 12px; right: 12px; bottom: var(--dock); display: flex; align-items: center; gap: 10px; padding: 12px 18px; z-index: 10;
    background: var(--ica-bg); border: 1px solid var(--ica-border); border-radius: 18px; box-shadow: 0 12px 40px rgb(0 0 0 / .18);
    transform: translateY(calc(100% + var(--dock) + 20px)); transition: transform .3s cubic-bezier(.3, 1.4, .5, 1);
  }
  .removebar.open { transform: none; }
  @keyframes fade { from { opacity: 0; } }
</style>
