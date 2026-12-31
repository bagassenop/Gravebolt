/**
 * bun run build
 *   dist/          a normal static site, for any host
 *   dist-single/   the whole game in one index.html you can double-click
 */
import { rm } from "node:fs/promises";

await rm("dist", { recursive: true, force: true });
await rm("dist-single", { recursive: true, force: true });
const base = { entrypoints: ["src/index.html"] as string[], minify: true, define: { "process.env.NODE_ENV": '"production"' } };

const site = await Bun.build({ ...base, outdir: "dist", publicPath: "./" });
if (!site.success) { console.error(site.logs); process.exit(1); }

// One file: every asset the site build wrote goes back in as a data: URL.
const types: Record<string, string> = { glb: "model/gltf-binary", png: "image/png", woff2: "font/woff2", woff: "font/woff" };
let js = "", css = "";
const assets = new Map<string, string>();
for (const f of site.outputs) {
  const name = f.path.split(/[\\/]/).pop()!, ext = name.split(".").pop()!;
  if (ext === "js") js = await f.text();
  else if (ext === "css") css = await f.text();
  else if (types[ext]) assets.set(name, `data:${types[ext]};base64,${Buffer.from(await f.arrayBuffer()).toString("base64")}`);
}
const inline = (s: string) => {
  for (const [name, data] of assets) s = s.replaceAll(`./${name}`, () => data);
  return s;
};
css = inline(css.replace(/,\s*url\([^)]*\.woff"?\)\s*format\("?woff"?\)/g, "")); // woff2 is enough
js = inline(js).replaceAll("</script", "<\\/script");
const html = (await Bun.file("src/index.html").text())
  .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`)
  .replace(/<script type="module"[^>]*><\/script>/, () => `<script type="module">${js}</script>`);
await Bun.write("dist-single/index.html", html);
console.log(`dist/ and dist-single/index.html (${(html.length / 1e6).toFixed(1)} MB)`);
