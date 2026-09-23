import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");
export function persistentSecret(dir: string, configured?: string) {
  if (configured) return configured;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const p = path.join(dir, "session.key");
  if (!fs.existsSync(p))
    fs.writeFileSync(p, crypto.randomBytes(48).toString("hex"), {
      mode: 0o600,
      flag: "wx",
    });
  return fs.readFileSync(p, "utf8");
}
export function createStore(session: any, dir: string) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return new (class extends session.Store {
    cache = new Map<string, { data: any; written: number }>();
    file(sid: string) {
      return path.join(
        dir,
        crypto.createHash("sha256").update(sid).digest("hex") + ".json",
      );
    }
    get(sid: string, cb: any) {
      try {
        const cached = this.cache.get(sid);
        const data =
          cached?.data || JSON.parse(fs.readFileSync(this.file(sid), "utf8"));
        const days = data.timeoutDays ?? 7,
          expires = data.cookie?.expires;
        if (
          (data.rememberMe !== false &&
            days > 0 &&
            data.lastActivity &&
            Date.now() - data.lastActivity > days * 86400000) ||
          (data.rememberMe === false &&
            expires &&
            Date.now() > Date.parse(expires))
        ) {
          this.destroy(sid, () => {});
          return cb(null, null);
        }
        cb(null, structuredClone(data));
      } catch (e) {
        cb((e as NodeJS.ErrnoException).code === "ENOENT" ? null : e, null);
      }
    }
    set(sid: string, data: any, cb: (error?: unknown) => void = () => {}) {
      try {
        const p = this.file(sid),
          tmp = p + ".tmp";
        fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
        fs.renameSync(tmp, p);
        this.cache.set(sid, {
          data: structuredClone(data),
          written: Date.now(),
        });
        if (this.cache.size > 500)
          this.cache.delete(this.cache.keys().next().value!);
        cb();
      } catch (e) {
        cb(e as never);
      }
    }
    touch(sid: string, data: any, cb: (error?: unknown) => void = () => {}) {
      const cached = this.cache.get(sid);
      if (cached && Date.now() - cached.written < 60000) {
        cached.data = structuredClone(data);
        cb();
      } else this.set(sid, data, cb);
    }
    destroy(sid: string, cb: (error?: unknown) => void = () => {}) {
      this.cache.delete(sid);
      try {
        fs.unlinkSync(this.file(sid));
        cb();
      } catch (e) {
        cb(
          ((e as NodeJS.ErrnoException).code === "ENOENT"
            ? undefined
            : e) as never,
        );
      }
    }
  })();
}
export function applySessionPolicy(req: any, account: any) {
  if (!req.session?.authenticated) return;
  const days = Number(account?.preferences?.sessionTimeoutDays ?? 0);
  req.session.timeoutDays = Number.isInteger(days) && days >= 0 ? days : 0;
  req.session.lastActivity = Date.now();
  req.session.cookie.maxAge =
    req.session.rememberMe === false
      ? null
      : (req.session.timeoutDays || 400) * 86400000;
}
