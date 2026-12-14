<script lang="ts">
  import { matchRoute } from "@immich-community-apps/sdk";
  import { ctx, mood } from "./lib/app.svelte.ts";
  import Gallery from "./routes/Gallery.svelte";
  import Wizard from "./routes/Wizard.svelte";
  import Editor from "./routes/Editor.svelte";

  let path = $state(ctx().router.path);
  $effect(() => ctx().router.onChange((p) => { path = p; scrollTo(0, 0); }));

  const route = $derived.by(() => {
    // Search terms travel as a path segment, because ICA shells before the fix dropped "?query" from in-app
    // paths. "?q=" is accepted too, for links made by hand.
    const [pathname = "/", search = ""] = path.split("?");
    const qs = new URLSearchParams(search).get("q") ?? "";
    let m: Record<string, string> | null;
    if ((m = matchRoute("/new", pathname) ?? matchRoute("/new/:q", pathname))) return { name: "wizard" as const, q: m.q ?? qs };
    if ((m = matchRoute("/album/:id/add", pathname) ?? matchRoute("/album/:id/add/:q", pathname))) return { name: "wizard" as const, albumId: m.id, q: m.q ?? qs };
    if ((m = matchRoute("/album/:id", pathname))) return { name: "editor" as const, id: m.id! };
    return { name: "gallery" as const };
  });
</script>

<div class="wiz" data-mode={mood.mode}>
  {#key path}
    {#if route.name === "wizard"}
      <Wizard albumId={route.albumId} initialQuery={route.q} />
    {:else if route.name === "editor"}
      <Editor id={route.id} />
    {:else}
      <Gallery />
    {/if}
  {/key}
</div>
