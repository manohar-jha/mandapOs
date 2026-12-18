import fs from "node:fs";
import * as icons from "lucide";
import { build } from "esbuild";
const dir = "dist";
fs.mkdirSync(dir, { recursive: true });
let css = fs
  .readFileSync("app/styles.css", "utf8")
  .replace(/^@import.*$/gm, "");
for (const [name, path, weight, style] of [
  [
    "DM Sans Variable",
    "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal",
    "100 1000",
    "normal",
  ],
  ...["normal", "italic"].map((style) => [
    "Cormorant Garamond",
    "@fontsource/cormorant-garamond/files/cormorant-garamond-latin-600-" +
      style,
    "600",
    style,
  ]),
]) {
  css +=
    '@font-face{font-family:"' +
    name +
    '";font-weight:' +
    weight +
    ";font-style:" +
    style +
    ";src:url(data:font/woff2;base64," +
    fs.readFileSync("node_modules/" + path + ".woff2", "base64") +
    ') format("woff2")}';
}
const js = (
  await build({
    entryPoints: ["app/main.js"],
    bundle: true,
    minify: true,
    write: false,
    legalComments: "inline",
  })
).outputFiles[0].text;
const html = fs
  .readFileSync("app/index.html", "utf8")
  .replace(
    /@(\w+)/g,
    (_, name) =>
      '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
      icons[name]
        .map(
          ([tag, attrs]) =>
            "<" +
            tag +
            " " +
            Object.entries(attrs)
              .map(([k, v]) => k + '="' + v + '"')
              .join(" ") +
            "/>",
        )
        .join("") +
      "</svg>",
  )
  .replace("/*CSS*/", () => css)
  .replace("/*JS*/", () => js.replace(/<\/script/gi, "<\\/script"));
const credits = [
  "three",
  "suncalc",
  "lucide",
  "@fontsource-variable/dm-sans",
  "@fontsource/cormorant-garamond",
]
  .map(
    (name) =>
      name +
      "\n" +
      fs.readFileSync("node_modules/" + name + "/LICENSE", "utf8"),
  )
  .join("\n\n");
fs.writeFileSync(
  dir + "/index.html",
  html.replace(
    "</body>",
    () =>
      '<template id="credits">' +
      credits.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
      "</template></body>",
  ),
);
await build({
  entryPoints: ["solver/handler.js"],
  platform: "node",
  format: "cjs",
  bundle: true,
  outfile: dir + "/handler.cjs",
});
