import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createApp } from "../dist-server/app.js";

let server, app;
before(async () => {
  server = createServer(async (req, res) => {
    if (req.url === "/api/console/stream?serverId=example") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write('data: {"type":"initial","lines":["Hello"]}\n\n');
      setTimeout(() => res.end(": heartbeat\n\n"), 40);
      return;
    }
    if (req.url === "/api/private") {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end('{"error":"Unauthorized"}');
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Set-Cookie": [
        "connect.sid=example; HttpOnly; Secure; SameSite=Lax",
        "test=second; HttpOnly",
      ],
    });
    res.end(
      JSON.stringify({
        method: req.method,
        url: req.url,
        body,
        cookie: req.headers.cookie,
        server: req.headers["x-server-id"],
        proto: req.headers["x-forwarded-proto"],
      }),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  app = createApp(`http://127.0.0.1:${server.address().port}`);
});
after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});
test("forwards selected server, secure session, method and JSON without changing credentials", async () => {
  const response = await app.request(
    "https://panel.athergrid.dev/api/example?path=test",
    {
      method: "POST",
      headers: {
        Host: "panel.athergrid.dev",
        Origin: "https://panel.athergrid.dev",
        Cookie: "connect.sid=example",
        "X-Server-Id": "example",
        "X-Forwarded-Proto": "https",
        "Content-Type": "application/json",
      },
      body: '{"value":"test"}',
    },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    method: "POST",
    url: "/api/example?path=test",
    body: '{"value":"test"}',
    cookie: "connect.sid=example",
    server: "example",
    proto: "https",
  });
  assert.equal(response.headers.getSetCookie().length, 2);
  assert.match(response.headers.getSetCookie()[0], /HttpOnly; Secure/);
  assert.equal(response.headers.get("cache-control"), "no-store");
});
test("rejects cross-site mutations before they reach the operation service", async () => {
  const response = await app.request(
    "https://panel.athergrid.dev/api/example",
    {
      method: "POST",
      headers: {
        Host: "panel.athergrid.dev",
        Origin: "https://other.example",
        "Sec-Fetch-Site": "cross-site",
      },
      body: "{}",
    },
  );
  assert.equal(response.status, 403);
});
test("retains authentication failures and JSON errors", async () => {
  const response = await app.request("/api/private");
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Unauthorized" });
});
test("streams console history and heartbeat without buffering the whole response", async () => {
  const response = await app.request("/api/console/stream?serverId=example");
  assert.equal(response.headers.get("x-accel-buffering"), "no");
  assert.match(response.headers.get("content-type"), /text\/event-stream/);
  const reader = response.body.getReader();
  const first = new TextDecoder().decode((await reader.read()).value);
  assert.match(first, /"type":"initial"/);
  let remaining = "";
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    remaining += new TextDecoder().decode(part.value);
  }
  assert.match(first + remaining, /heartbeat/);
});
test("serves React entry, avoids caching HTML, and returns real 404 for missing assets", async () => {
  const entry = await app.request("/");
  assert.equal(entry.status, 200);
  assert.match(await entry.text(), /type="module"/);
  assert.equal(entry.headers.get("cache-control"), "no-cache");
  assert.equal((await app.request("/assets/missing.js")).status, 404);
  assert.equal((await app.request("/healthz")).status, 200);
});
