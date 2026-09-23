import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Upload } from "lucide-react";
import ServerAvatar from "../ServerAvatar";
import { mutate, useResource } from "../api";
import { Button, ErrorBox, Field, useUI } from "../ui";
import { Select } from "../Select";
import { readIcon } from "../icon";
import type { Server } from "../types";
export default function CreateServer({
  close,
  created,
}: {
  close: () => void;
  created: () => void;
}) {
  const [software, setSoftware] = useState("Paper"),
    [version, setVersion] = useState(""),
    [icon, setIcon] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const { toast } = useUI();
  const upload = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!busy) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [busy]);
  const versions = useResource<{
    versions: (string | { id?: string; version?: string })[];
  }>(`/api/v2/software/versions?software=${software.toLowerCase()}`);
  const available = (versions.data?.versions || [])
    .map((v) => (typeof v === "string" ? v : v.id || v.version || ""))
    .filter(Boolean)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  useEffect(() => {
    setVersion(available[0] || "");
  }, [software, versions.data]);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!version) return;
    const v = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      const r = await mutate<{
        server: Server;
        dns?: { warning?: string; success?: boolean; errors?: string[] };
        message: string;
      }>("/api/v2/servers/create", {
        ...v,
        software,
        version,
        ...(icon ? { iconBase64: icon } : {}),
      });
      toast(r.message);
      if (r.dns?.warning || r.dns?.success === false)
        toast(
          r.dns.warning ||
            r.dns.errors?.join(" ") ||
            "Server created. DNS needs configuration.",
          "error",
        );
      created();
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="create-server-page">
      <Button kind="quiet" className="create-back" onClick={close} disabled={busy}><ArrowLeft size={16} />Your servers</Button>
      <header className="create-page-heading"><h1>Create a server</h1><p>Choose your software and give your next world a home.</p></header>
      <form onSubmit={create} className="create-server-form">
        <div className="create-form-main">
          <section className="create-section" aria-labelledby="create-identity">
            <div className="create-section-heading"><h2 id="create-identity">Server identity</h2><p>The name and address your players will use.</p></div>
            <div className="create-field-grid">
            <Field label="Server name">
              <input
                name="name"
                required
                maxLength={32}
                placeholder="My Minecraft server"
              />
            </Field>
            <Field
              label="Address"
              hint="Your server will use this address on athergrid.dev."
            >
              <div className="input-suffix">
                <input
                  name="subdomain"
                  required
                  minLength={2}
                  maxLength={32}
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  placeholder="survival"
                />
                <span>.athergrid.dev</span>
              </div>
            </Field>
            </div>
          </section>
          <section className="create-section" aria-labelledby="create-software">
            <div className="create-section-heading"><h2 id="create-software">Software</h2><p>The server type is fixed after creation. Compatible builds can be updated later.</p></div>
            <div className="create-field-grid">
            <Field label="Software">
              <Select
                value={software}
                onChange={(e) => setSoftware(e.target.value)}
              >
                {["Paper", "Purpur", "Folia", "Fabric", "Vanilla"].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Minecraft version">
              <Select
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                disabled={versions.loading}
              >
                <option value="">
                  {versions.loading ? "Loading versions…" : "Choose a version"}
                </option>
                {available.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          </section>
          <section className="create-section" aria-labelledby="create-appearance">
            <div className="create-section-heading"><h2 id="create-appearance">Appearance</h2><p>Personalise how your server appears in Minecraft.</p></div>
          <Field label="MOTD" hint="Shown in the Minecraft server list.">
            <input
              name="motd"
              maxLength={256}
              defaultValue="Welcome to Athergrid!"
            />
          </Field>
          <div className="identity-preview">
            <ServerAvatar src={icon ? `data:image/png;base64,${icon}` : undefined} />
            <Button onClick={() => upload.current?.click()} disabled={busy}>
              <Upload size={16} />
              Choose icon
            </Button>
              <input
                ref={upload}
                type="file"
                accept="image/png"
                hidden
                disabled={busy}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    setIcon(await readIcon(f));
                    setError("");
                  } catch (err) {
                    setError((err as Error).message);
                  }
                  e.target.value = "";
                }}
              />
            <small>64 × 64 PNG · up to 256 KB</small>
          </div>
          </section>
          <div className="create-review">
          <label className="checkbox-row">
            <input type="checkbox" required disabled={busy} /><span>I agree to the{" "}
            <a
              href="https://aka.ms/MinecraftEULA"
              target="_blank"
              rel="noreferrer"
            >
              Minecraft EULA
            </a>.</span>
          </label>
          <ErrorBox
            error={error || versions.error}
            retry={versions.error ? versions.reload : undefined}
          />
          {busy && (
            <p className="notice">
              Downloading software and provisioning your server. Keep this
              window open.
            </p>
          )}
        </div>
        <div className="create-form-actions">
          <Button onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            kind="primary"
            busy={busy}
            disabled={!version || versions.loading}
          >
            Create server
          </Button>
        </div>
        </div>
        <aside className="create-help" aria-label="About your new server">
          <ServerAvatar src={icon ? `data:image/png;base64,${icon}` : undefined} />
          <h2>Ready when you are</h2>
          <p>Your server is created stopped. Open it from Your servers and press Start when you are ready to play.</p>
          <dl><div><dt>Server address</dt><dd>Your chosen name on athergrid.dev</dd></div><div><dt>Software</dt><dd>{software} {version}</dd></div></dl>
        </aside>
      </form>
    </main>
  );
}
