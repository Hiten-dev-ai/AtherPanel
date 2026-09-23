import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
const server = serve(
  {
    fetch: createApp(process.env.OPERATIONS_URL).fetch,
    hostname: "127.0.0.1",
    port: Number(process.env.PORT || 5057),
  },
  (info) =>
    console.log(`AtherPanel React/Hono listening on 127.0.0.1:${info.port}`),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 4000).unref();
  });
