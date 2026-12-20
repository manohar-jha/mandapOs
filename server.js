import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { handler } from "./dist/handler.cjs";
import { route } from "./solver/handler.js";
import { localRepository } from "./solver/local.js";

export function demoServer(repo = localRepository()) {
  return createServer(async (req, res) => {
    const rawPath = req.url.split("?")[0];
    const local = rawPath.startsWith("/weddings/");
    if (local) {
      const host = req.headers.host;
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
          (req.headers.origin && req.headers.origin !== "http://" + host))
        return res.writeHead(403).end();
    }
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 262144) return res.writeHead(413).end();
        chunks.push(chunk);
      }
      const event = {
        rawPath, requestContext: { http: { method: req.method } },
        body: Buffer.concat(chunks).toString("base64"), isBase64Encoded: true,
      };
      const out = local ? await route(event, () => repo) : await handler(event);
      res.writeHead(out.statusCode, out.headers).end(out.body);
    } catch {
      res.writeHead(500).end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  demoServer().listen(4173, "127.0.0.1", () =>
    console.log("MandapOS local demo at http://127.0.0.1:4173/"),
  );
