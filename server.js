import { createServer } from "node:http";
import { handler } from "./dist/handler.cjs";
createServer(async (req, res) => {
  if (!(
    (req.method === "GET" && req.url === "/") ||
    (req.method === "POST" && req.url === "/optimize")
  ))
    return res.writeHead(404).end();
  let body = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 64000) return res.writeHead(413).end();
  }
  const out = await handler({
    requestContext: { http: { method: req.method } },
    body,
  });
  res.writeHead(out.statusCode, out.headers).end(out.body);
}).listen(4173, "127.0.0.1", () =>
  console.log("MandapOS at http://127.0.0.1:4173/"),
);
