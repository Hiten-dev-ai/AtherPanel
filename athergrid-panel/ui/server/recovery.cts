import fs = require("node:fs");
import path = require("node:path");
import crypto = require("node:crypto");
import nodemailer = require("nodemailer");
import { Hono } from "hono";

export function registerRecovery(
  router: Hono<any>,
  dataDir: string,
  accounts: any,
) {
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const keyFile = path.join(dataDir, "smtp.key"),
    settingsFile = path.join(dataDir, "smtp.json"),
    tokenFile = path.join(dataDir, "reset-tokens.json"),
    accountFile = path.join(dataDir, "accounts.json");
  if (!fs.existsSync(keyFile))
    fs.writeFileSync(keyFile, crypto.randomBytes(32), {
      flag: "wx",
      mode: 0o600,
    });
  const key = fs.readFileSync(keyFile);
  const read = (file: string, fallback: any) => {
    try {
      return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      return fallback;
    }
  };
  const write = (file: string, data: unknown) => {
    const temp = `${file}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(temp, file);
  };
  const seal = (value: string) => {
    const iv = crypto.randomBytes(12),
      cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    return [
      iv.toString("base64"),
      Buffer.concat([cipher.update(value, "utf8"), cipher.final()]).toString(
        "base64",
      ),
      cipher.getAuthTag().toString("base64"),
    ].join(".");
  };
  const open = (value: string) => {
    const [iv, text, tag] = value.split(".");
    const cipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(iv, "base64"),
    );
    cipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([
      cipher.update(Buffer.from(text, "base64")),
      cipher.final(),
    ]).toString("utf8");
  };
  const publicSettings = () => {
    const s = read(settingsFile, {});
    return {
      smtpHost: s.smtpHost || "",
      smtpPort: s.smtpPort || 587,
      smtpUsername: s.smtpUsername || "",
      smtpSecure: s.smtpSecure ?? false,
      smtpHasPassword: Boolean(s.password),
      mailFrom: s.mailFrom || "",
      smtpConfigured: Boolean(s.smtpHost && s.mailFrom),
      updatedAt: s.updatedAt || null,
    };
  };
  const transport = () => {
    const s = read(settingsFile, {});
    if (!s.smtpHost || !s.mailFrom)
      throw new Error("Configure SMTP in Settings → Email delivery first.");
    return {
      from: s.mailFrom,
      client: nodemailer.createTransport({
        host: s.smtpHost,
        port: s.smtpPort,
        secure: s.smtpSecure,
        requireTLS: !s.smtpSecure,
        auth: s.smtpUsername
          ? { user: s.smtpUsername, pass: s.password ? open(s.password) : "" }
          : undefined,
        connectionTimeout: 10000,
        socketTimeout: 15000,
        tls: { rejectUnauthorized: true },
      }),
    };
  };
  router.get("/api/v2/email-settings", (c) => {
    if (accounts.current(c.env.incoming)?.role !== "Admin")
      return c.json({ error: "Admin access required." }, 403);
    return c.json(publicSettings());
  });
  router.patch("/api/v2/email-settings", (c) => {
    if (accounts.current(c.env.incoming)?.role !== "Admin")
      return c.json({ error: "Admin access required." }, 403);
    const b = c.env.incoming.body || {},
      old = read(settingsFile, {});
    const port = Number(b.smtpPort);
    if (
      typeof b.smtpHost !== "string" ||
      !/^[a-z0-9.-]{1,253}$/i.test(b.smtpHost) ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535 ||
      typeof b.smtpSecure !== "boolean" ||
      typeof b.smtpUsername !== "string" ||
      b.smtpUsername.length > 254 ||
      typeof b.mailFrom !== "string" ||
      /[\r\n]/.test(b.mailFrom) ||
      !/^([^<>]*<)?[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?$/.test(b.mailFrom)
    )
      return c.json(
        { error: "Enter a valid SMTP host, port, username and sender email." },
        400,
      );
    if (
      b.smtpPassword !== undefined &&
      (typeof b.smtpPassword !== "string" || b.smtpPassword.length > 512)
    )
      return c.json({ error: "Invalid SMTP password." }, 400);
    write(settingsFile, {
      smtpHost: b.smtpHost.trim(),
      smtpPort: port,
      smtpSecure: b.smtpSecure,
      smtpUsername: b.smtpUsername.trim(),
      mailFrom: b.mailFrom.trim(),
      password: b.smtpPassword ? seal(b.smtpPassword) : old.password,
      updatedAt: new Date().toISOString(),
    });
    return c.json({
      ...publicSettings(),
      message: "Email delivery settings saved.",
    });
  });
  router.post("/api/v2/email-settings/verify", async (c) => {
    if (accounts.current(c.env.incoming)?.role !== "Admin")
      return c.json({ error: "Admin access required." }, 403);
    try {
      await transport().client.verify();
      return c.json({
        message:
          "SMTP connection and authentication verified. No email was sent.",
      });
    } catch {
      return c.json(
        {
          error:
            "SMTP connection failed. Check host, port, TLS mode and credentials.",
        },
        400,
      );
    }
  });
  const limits = new Map<string, { count: number; expires: number }>();
  router.post("/api/v2/auth/forgot-password", async (c) => {
    const ip = c.env.incoming.ip || "unknown",
      now = Date.now();
    for (const [k, v] of limits) if (v.expires < now) limits.delete(k);
    const limit = limits.get(ip) || { count: 0, expires: now + 900000 };
    limit.count++;
    limits.set(ip, limit);
    if (limit.count > 5)
      return c.json(
        { error: "Please wait 15 minutes before requesting another reset." },
        429,
      );
    const email = String(c.env.incoming.body?.email || "")
      .trim()
      .toLowerCase();
    const users = read(accountFile, []).filter(
      (u: any) => u.active && u.email?.toLowerCase() === email,
    );
    if (users.length === 1 && email) {
      const user = users[0],
        token = crypto.randomBytes(32).toString("hex"),
        hash = crypto.createHash("sha256").update(token).digest("hex");
      const list = read(tokenFile, []).filter(
        (t: any) => t.expires > now && t.userId !== user.id,
      );
      write(tokenFile, [
        ...list,
        {
          hash,
          userId: user.id,
          expires: now + 15 * 60 * 1000,
          sessionVersion: user.sessionVersion,
        },
      ]);
      try {
        const mail = transport();
        await mail.client.sendMail({
          from: mail.from,
          to: user.email,
          subject: "Reset your AtherPanel password",
          text: `A password reset was requested for your AtherPanel account.\n\nOpen this link within 15 minutes:\nhttps://panel.athergrid.dev/#reset-password?token=${token}\n\nIf you did not request this, you can ignore this email. Your password has not changed.`,
        });
      } catch {
        write(
          tokenFile,
          read(tokenFile, []).filter((t: any) => t.hash !== hash),
        );
        console.warn("[Recovery] Reset email could not be delivered.");
      }
    }
    return c.json(
      {
        message:
          "If an active account matches this email, a reset link will be sent. Check your inbox and spam folder.",
      },
      202,
    );
  });
  router.post("/api/v2/auth/reset-password", (c) => {
    const { token, password } = c.env.incoming.body || {};
    if (
      typeof token !== "string" ||
      !/^[a-f0-9]{64}$/.test(token) ||
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 200
    )
      return c.json(
        {
          error: "Use a valid reset link and a password of 12–200 characters.",
        },
        400,
      );
    const hash = crypto.createHash("sha256").update(token).digest("hex"),
      tokens = read(tokenFile, []),
      found = tokens.find(
        (t: any) => t.hash === hash && t.expires > Date.now(),
      ),
      users = read(accountFile, []),
      user = users.find(
        (u: any) =>
          u.id === found?.userId &&
          u.active &&
          u.sessionVersion === found.sessionVersion,
      );
    if (!user)
      return c.json(
        {
          error:
            "This reset link has expired or was already used. Request a new one.",
        },
        400,
      );
    const salt = crypto.randomBytes(16).toString("hex");
    user.passwordHash = `${salt}:${crypto.scryptSync(password, salt, 64).toString("hex")}`;
    user.sessionVersion = (user.sessionVersion || 0) + 1;
    write(accountFile, users);
    write(
      tokenFile,
      tokens.filter((t: any) => t.userId !== user.id),
    );
    return c.json({
      message: "Password reset. Sign in with your new password.",
    });
  });
}
