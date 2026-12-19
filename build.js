import { publicConfig } from "./infra/config.js";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isBuiltin } from "node:module";
import * as icons from "lucide";
import { build } from "esbuild";
const dir = process.env.MANDAPOS_BUILD_DIR || "dist";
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
const settings = process.env.MANDAPOS_PUBLIC_OUTPUTS;
const config = settings && publicConfig(JSON.parse(fs.readFileSync(settings, "utf8").replace(/^\uFEFF/, "")));
const accessPlugin = {
  name: "public-access-config",
  setup(builder) {
    builder.onLoad({filter: /[\\/]app[\\/]access\.js$/}, ({path}) => {
      const source = fs.readFileSync(path,"utf8");
      const marker = "export const accessConfig = null;";
      if (!source.includes(marker)) throw Error("Review the planner access config interface.");
      return {contents:source.replace(marker, "export const accessConfig = " + JSON.stringify(config) + ";")};
    });
  },
};
const js = (
  await build({
    entryPoints: ["app/main.js"],
    bundle: true,
    plugins: config ? [accessPlugin] : [],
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
const lambda = await build({
  entryPoints: ["solver/handler.js"],
  // Both main and the proposed backend branch defer loading the runtime SDK.
  // Replace just that loader in the bundle, keeping the source adapter intact.
  plugins: [{
    name: "bundle-dynamodb",
    setup(builder) {
      builder.onResolve({filter: /^node:module$/}, ({importer}) => {
        if (importer === fs.realpathSync("solver/dynamo.js"))
          return {path: "sdk-loader", namespace: "mandapos"};
      });
      builder.onLoad({filter: /^sdk-loader$/, namespace: "mandapos"}, () => ({
        resolveDir: process.cwd(),
        contents: 'export const createRequire = () => name => {' +
          'if (name !== "@aws-sdk/client-dynamodb") throw Error("Unexpected adapter dependency");' +
          'return require("@aws-sdk/client-dynamodb"); };',
      }));
    },
  }],
  target: "node22",
  metafile: true,
  platform: "node",
  format: "cjs",
  bundle: true,
  outfile: dir + "/handler.cjs",
});

if (!Object.keys(lambda.metafile.inputs).some(p => p.includes("@aws-sdk/client-dynamodb/")))
  throw Error("Missing packaged DynamoDB SDK");

// Only Node built-ins may remain external: deploy dist/ without node_modules.
for (const output of Object.values(lambda.metafile.outputs))
  for (const dependency of output.imports)
    if (dependency.external && !isBuiltin(dependency.path))
      throw new Error("Unbundled Lambda dependency: " + dependency.path);
const sha256 = (file) => createHash("sha256").update(fs.readFileSync(dir + "/" + file)).digest("hex");
fs.writeFileSync(dir + "/manifest.json", JSON.stringify({
  runtime: "nodejs22.x",
  files: Object.fromEntries(["index.html", "handler.cjs"].map((file) => [file, sha256(file)])),
}, null, 2) + "\n");
