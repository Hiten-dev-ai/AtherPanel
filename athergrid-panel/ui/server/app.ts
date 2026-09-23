import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { proxy } from "hono/proxy";
import { fileURLToPath } from "node:url";

// The established operation service retains sessions, RCON, filesystem guards,
// backups and locking. Hono owns the public application and streams its API.
export function createApp(
  upstream = "http://127.0.0.1:5055",
  root = fileURLToPath(new URL("../dist", import.meta.url)),
) {
  const origin = new URL(upstream);
  if (origin.hostname !== "127.0.0.1")
    throw new Error("The operation service must use loopback.");
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "same-origin");
    c.header("X-Frame-Options", "DENY");
    await next();
  });
  app.get("/healthz", (c) =>
    c.json({ status: "ok", application: "atherpanel-react", version: "2.0.0" }),
  );
  app.all("/api/*", async (c) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
      const requestOrigin = c.req.header("origin");
      const expectedHost = c.req.header("host");
      if (
        c.req.header("sec-fetch-site") === "cross-site" ||
        (requestOrigin && new URL(requestOrigin).host !== expectedHost)
      ) {
        return c.json(
          { error: "This request must originate from the panel." },
          403,
        );
      }
    }
    const url = new URL(c.req.url);
    const headers = new Headers(c.req.raw.headers);
    for (const name of [
      "connection",
      "transfer-encoding",
      "keep-alive",
      "upgrade",
      "te",
      "trailer",
    ])
      headers.delete(name);
    headers.set("host", origin.host);
    headers.set("x-forwarded-host", c.req.header("host") || "");
    const response = await proxy(
      `${origin.origin}${url.pathname}${url.search}`,
      {
        raw: c.req.raw,
        headers,
        redirect: "manual",
      },
    );
    response.headers.set(
      "Cache-Control",
      url.pathname.endsWith("/console/stream")
        ? "no-cache, no-transform"
        : "no-store",
    );
    if (url.pathname.endsWith("/console/stream"))
      response.headers.set("X-Accel-Buffering", "no");
    return response;
  });
  app.use("/assets/*", async (c, next) => {
    c.header("Cache-Control", "public, max-age=31536000, immutable");
    await next();
  });
  app.use("*", async (c, next) => {
    if (!c.req.path.startsWith("/assets/"))
      c.header("Cache-Control", "no-cache");
    await next();
  });
  app.use("*", serveStatic({ root }));
  app.get("*", async (c, next) => {
    if (/\.[a-z0-9]+$/i.test(c.req.path)) return c.notFound();
    return serveStatic({ path: `${root}/index.html` })(c, next);
  });
  app.onError((error, c) => {
    console.error("Panel request failed:", error.message);
    return c.json(
      { error: "The panel could not reach the server. Please retry." },
      502,
    );
  });
  return app;
}
