import { readIcon } from "../icon";
import ServerAvatar from "../ServerAvatar";
import SoftwareIcon from "../SoftwareIcon";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Cpu,
  Globe,
  Package,
  Server as ServerIcon,
  Settings,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import { api, base64, mutate, useResource } from "../api";
import type { Server, Software } from "../types";
import { Button, Card, ErrorBox, Field, Loading, useUI } from "../ui";
import { useMetrics } from "../metrics";
import Management from "./Management";
import Extensions from "./Extensions";
import { useDirty } from "./Files";
import Markdown from "../Markdown";
const categories = [
  ["identity", "Identity", "Name, icon and MOTD", ServerIcon],
  ["properties", "Properties", "Gameplay and server rules", Settings],
  [
    "plugin-configs",
    "Plugin settings",
    "Installed plugin configuration",
    SlidersHorizontal,
  ],
  ["software", "Software", "Updates and changelog", Package],
  ["hardware", "Hardware", "Memory and CPU allocation", Cpu],
  ["ports", "Network & ports", "Connections and firewall", Globe],
] as const;
export default function ServerSettings({
  server,
  category,
  go,
  updated,
}: {
  server: Server;
  category?: string;
  go: (route: string) => void;
  updated: (s: Server) => void;
}) {
  const selected = category || "identity",
    label = categories.find((c) => c[0] === selected)?.[1] || "Identity";
  return (
    <div className={`settings-page ${category ? "detail-open" : ""}`}>
      <div className="settings-mobile-header">
        <Button
          kind="quiet"
          onClick={() => go(category ? "server-settings" : "dashboard")}
        >
          <ArrowLeft size={16} />
          Back
        </Button>
        <span>
          Server settings
          {category && (
            <>
              <ChevronRight size={14} />
              <strong>{label}</strong>
            </>
          )}
        </span>
      </div>
      <div className="settings-layout">
        <aside
          className="settings-navigation"
          aria-label="Server settings categories"
        >
          <div className="settings-category-list">
            <section className="settings-category-group">
              <p>Server configuration</p>
              <div>
                {categories.map(([id, title, detail, Icon]) => (
                  <button
                    key={id}
                    className={selected === id ? "active" : ""}
                    onClick={() => go(`server-settings/${id}`)}
                    aria-current={selected === id ? "page" : undefined}
                  >
                    <span>
                      <Icon size={18} />
                    </span>
                    <span>
                      <strong>{title}</strong>
                      <small>{detail}</small>
                    </span>
                    <ChevronRight size={15} />
                  </button>
                ))}
              </div>
            </section>
          </div>
        </aside>
        <section
          className="settings-content"
          aria-label={`${label} settings`}
          key={selected}
        >
          <div className="settings-panel">
            <div className="settings-heading">
              <span className="eyebrow">{server.name}</span>
              <h1>{label}</h1>
            </div>
            <div className="grouped-settings-content">
              {selected === "identity" ? (
                <Identity server={server} updated={updated} />
              ) : selected === "software" ? (
                <SoftwareUpdates />
              ) : selected === "plugin-configs" ? (
                <Extensions page="plugin-configs" />
              ) : (
                <Management server={server} page={selected} />
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
function Identity({
  server,
  updated,
}: {
  server: Server;
  updated: (s: Server) => void;
}) {
  const r = useResource<{
      name: string;
      motd: string;
      hasIcon: boolean;
      iconUrl: string;
    }>("/api/v2/identity"),
    [icon, setIcon] = useState(""),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const { toast } = useUI();
  useDirty(dirty);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      await mutate(
        "/api/v2/identity",
        { ...v, ...(icon ? { iconBase64: icon } : {}) },
        "PATCH",
      );
      updated({ ...server, name: String(v.name) });
      setDirty(false);
      toast("Server identity saved. Restart to apply it in Minecraft.");
      await r.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <ErrorBox error={r.error || error} />
      {!r.data ? (
        <Loading />
      ) : (
        <form
          className="settings-card"
          onSubmit={save}
          onChange={() => setDirty(true)}
        >
          <div className="identity-preview">
            <ServerAvatar src={icon ? `data:image/png;base64,${icon}` : r.data.hasIcon ? r.data.iconUrl : undefined} />
            <label className="button">
              <Upload size={16} />
              Choose icon
              <input
                type="file"
                accept="image/png"
                hidden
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
            </label>
            <small>64 × 64 PNG · up to 256 KB</small>
          </div>
          <Field label="Server name">
            <input
              name="name"
              defaultValue={r.data.name}
              maxLength={60}
              required
            />
          </Field>
          <Field
            label="MOTD"
            hint="The message players see in their Minecraft server list. Colour codes use §."
          >
            <input name="motd" defaultValue={r.data.motd} maxLength={256} />
          </Field>
          <div className="settings-actions">
            <Button kind="primary" type="submit" busy={busy}>
              Save changes
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
function SoftwareUpdates() {
  const java = useResource<{ recommended:number; installed:number[]; configuredMajor:number|null }>("/api/v2/java", 10000);
  type Update = { phase: string; bytes: number; total: number; attempt: number; error?: string; message?: string };
  const [watching, setWatching] = useState(false);
  const job = useResource<{ update: Update | null }>("/api/v2/software/update-status", watching ? 1000 : 0);
  const r = useResource<Software & { upstreamError?: string }>(
      "/api/v2/software",
    ),
    status = useMetrics(),
    [busy, setBusy] = useState(false);
  const { act, run } = useUI();
  const update = job.data?.update;
  const updating = !!update && !["complete", "failed"].includes(update.phase);
  useEffect(() => {
    setWatching(updating);
    if (update?.phase === "complete") void r.reload();
  }, [updating, update?.phase]);
  return (
    <>
      <ErrorBox error={r.error} />
      {!r.data ? (
        <Loading />
      ) : (
        <>
          <Card>
            {r.data.updateAvailable && (
              <div className="update-banner">
                <strong>Update available</strong>
                <span>
                  Build {r.data.latestBuild} is ready. Installed:{" "}
                  {r.data.currentBuild}.
                </span>
              </div>
            )}
            <div className="card-heading software-heading">
              <SoftwareIcon software={r.data.software} />
              <h2>
                {r.data.software} {r.data.version}
              </h2>
            </div>
            <p className="muted">
              This server always uses {r.data.software}. Create a new server to
              choose another software type.
            </p>
            <div className="software-builds">
              <span>
                Installed build{" "}
                <strong>{r.data.currentBuild || "Unknown"}</strong>
              </span>
              <span>
                Latest build <strong>{r.data.latestBuild || "—"}</strong>
              </span>
            </div>
            {java.data && <p className="muted">Java {java.data.recommended} · automatic selection. Installed: {java.data.installed.join(", ") || "installed when starting"}.</p>}
            <ErrorBox error={java.error} />
            <ErrorBox error={r.data.upstreamError || update?.error || job.error || ""} />
            {updating && (
              <div className="software-progress" role="status">
                <span>{update.phase === "checking" ? "Checking the latest build…" : update.phase === "backing-up" ? "Creating safety backup…" : update.phase === "installing" ? "Installing verified update…" : `Downloading${update.attempt > 1 ? ` · retry ${update.attempt - 1}` : ""}`}</span>
                <strong>{update.total ? `${(update.bytes / 1048576).toFixed(1)} / ${(update.total / 1048576).toFixed(1)} MB` : "Preparing…"}</strong>
                <div className="download-track" role="progressbar" aria-label="Software download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={update.total ? Math.round(update.bytes / update.total * 100) : undefined}>
                  <span style={{ width: `${update.total ? Math.min(100, update.bytes / update.total * 100) : 0}%` }} />
                </div>
              </div>
            )}
            {update?.phase === "complete" && <p className="notice software-update-notice">{update.message}</p>}
            <div className="actions">
              <Button
                busy={busy}
                disabled={updating}
                onClick={async () => {
                  setBusy(true);
                  await run(async () => {
                    r.setData(await api("/api/v2/software?refresh=1"));
                  }, "");
                  setBusy(false);
                }}
              >
                Check for updates
              </Button>
              <Button
                kind="primary"
                busy={updating}
                disabled={
                  !r.data.updateAvailable ||
                  !!status.data?.online ||
                  !status.data
                }
                onClick={() =>
                  act({
                    title: `Update ${r.data!.software}?`,
                    description: `Install build ${r.data!.latestBuild} for Minecraft ${r.data!.version}. The existing JAR is saved as a backup.`,
                    submit: "Install update",
                    onSubmit: async () => {
                      const result = await mutate<{ message: string; update: Update }>("/api/v2/software/update");
                      job.setData({ update: result.update });
                      setWatching(true);
                      return result;
                    },
                  })
                }
              >
                {updating ? "Updating…" : r.data.updateAvailable ? "Update available" : "Up to date"}
              </Button>
            </div>
            {status.data?.online && r.data.updateAvailable && (
              <p className="notice software-update-notice">
                Stop the server using the top ribbon before installing this
                update.
              </p>
            )}
          </Card>
          <Card>
            <div className="card-heading">
              <h2>Changelog</h2>
            </div>
            {r.data.recentBuilds.length ? (
              r.data.recentBuilds.map((b) => (
                <article className="changelog-entry" key={b.build}>
                  <h3>Build {b.build}</h3>
                  <small className="muted">
                    {new Date(b.time).toLocaleString()}
                  </small>
                  <Markdown>
                    {b.summary || "No release notes supplied for this build."}
                  </Markdown>
                </article>
              ))
            ) : (
              <p className="muted">
                The software publisher has not supplied release notes for this
                version.
              </p>
            )}
          </Card>
        </>
      )}
    </>
  );
}
