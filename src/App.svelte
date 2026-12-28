<script lang="ts">
  import { matchRoute } from "@immich-community-apps/sdk";
  import { ctx, mood } from "./lib/app.svelte.ts";
  import { scan, settingsChanged } from "./lib/library.svelte.ts";
  import { parseDay } from "./lib/dates.ts";
  import Tabs from "./components/Tabs.svelte";
  import Ideas from "./routes/Ideas.svelte";
  import Calendar from "./routes/Calendar.svelte";
  import Compose from "./routes/Compose.svelte";
  import Gallery from "./routes/Gallery.svelte";
  import Wizard from "./routes/Wizard.svelte";
  import Editor from "./routes/Editor.svelte";

  let path = $state(ctx().router.path);
  $effect(() => ctx().router.onChange((p) => { path = p; scrollTo(0, 0); }));
  $effect(() => ctx().settings.onChange(settingsChanged));

  const route = $derived.by(() => {
    // Search terms travel as a path segment, because ICA shells before the fix dropped "?query" from in-app
    // paths. "?q=" is accepted too, for links made by hand.
    const [pathname = "/", search = ""] = path.split("?");
    const qs = new URLSearchParams(search).get("q") ?? "";
    let m: Record<string, string> | null;
    if ((m = matchRoute("/new", pathname) ?? matchRoute("/new/:q", pathname))) return { name: "wizard" as const, q: m.q ?? qs };
    if ((m = matchRoute("/album/:id/add", pathname) ?? matchRoute("/album/:id/add/:q", pathname))) return { name: "wizard" as const, albumId: m.id, q: m.q ?? qs };
    if ((m = matchRoute("/album/:id", pathname))) return { name: "editor" as const, id: m.id! };
    if (matchRoute("/albums", pathname)) return { name: "gallery" as const };
    if ((m = matchRoute("/make/idea/:key", pathname))) return { name: "compose" as const, key: m.key! };
    if ((m = matchRoute("/make/:from/:to", pathname))) {
      const from = parseDay(m.from!), to = parseDay(m.to!);
      if (from !== null && to !== null) return { name: "compose" as const, from: Math.min(from, to), to: Math.max(from, to) };
    }
    if ((m = matchRoute("/calendar", pathname) ?? matchRoute("/calendar/:year", pathname) ?? matchRoute("/calendar/:year/:month", pathname)))
      return { name: "calendar" as const, year: Number(m.year) || undefined, month: Number(m.month) || undefined };
    return { name: "ideas" as const };
  });
  // Everything built on dates needs the library; searching and editing albums doesn't.
  $effect(() => { if (["ideas", "calendar", "compose"].includes(route.name)) void scan(); });
</script>

<div class="wiz" data-mode={mood.mode}>
  {#if ["ideas", "calendar", "gallery"].includes(route.name) || (route.name === "wizard" && !route.albumId)}<Tabs current={route.name} />{/if}
  {#if route.name === "calendar"}
    <Calendar year={route.year} month={route.month} />
  {:else}
    {#key path}
      {#if route.name === "wizard"}
        <Wizard albumId={route.albumId} initialQuery={route.q} />
      {:else if route.name === "editor"}
        <Editor id={route.id} />
      {:else if route.name === "gallery"}
        <Gallery />
      {:else if route.name === "compose"}
        <Compose ideaKey={route.key} from={route.from} to={route.to} />
      {:else}
        <Ideas />
      {/if}
    {/key}
  {/if}
</div>
