import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");

type Notice = { id: string; title: string; body: string; url: string; at: string; priority: boolean; recipients: string[]; readBy: string[]; dismissedBy: string[] };
export function notificationStore(panelDir: string) {
  const file = path.join(panelDir, "data", "notifications.json");
  function read(): Notice[] {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); }
    catch (error: any) { if (error.code === "ENOENT") return []; throw error; }
  }
  function write(items: Notice[]) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = file + ".tmp";
    fs.writeFileSync(temp, JSON.stringify(items.slice(-200)), { mode: 0o600 });
    fs.renameSync(temp, file);
  }
  return {
    add(title: string, body: string, url: string, recipients: string[]) {
      if (!recipients.length) return;
      const safeUrl = url.startsWith("/") && !url.startsWith("//") ? url : "/";
      write([...read(), { id: crypto.randomUUID(), title, body, url: safeUrl, at: new Date().toISOString(), priority: /fail|crash|error|offline|critical/i.test(title), recipients, readBy: [], dismissedBy: [] }]);
    },
    list(userId: string) {
      return read().filter(n => n.recipients.includes(userId) && !n.dismissedBy.includes(userId)).reverse().map(({ recipients, dismissedBy, readBy, ...n }) => ({ ...n, read: readBy.includes(userId) }));
    },
    update(userId: string, action: string, id?: string) {
      const items = read();
      for (const item of items) if (item.recipients.includes(userId) && (!id || item.id === id)) {
        const target = action === "dismiss" ? item.dismissedBy : item.readBy;
        if (!target.includes(userId)) target.push(userId);
      }
      write(items);
    },
  };
}
export function registerNotifications(app: any, d: any) {
  const store = notificationStore(d.panelDir);
  app.get("/api/v2/notifications", d.requireAuth, (req: any, res: any) => res.json({ items: store.list(d.accounts.current(req).id) }));
  app.post("/api/v2/notifications", d.requireAuth, (req: any, res: any) => {
    const { action, id } = req.body || {};
    if (!["read", "dismiss"].includes(action) || id !== undefined && typeof id !== "string") return res.status(400).json({ error: "Choose a valid notification action." });
    store.update(d.accounts.current(req).id, action, id);
    res.json({ success: true });
  });
}
