import { capabilities } from "../capabilities";
import Markdown from "../Markdown";
import type { Server } from "../types";
import { Select } from "../Select";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Download,
  Package,
  Save,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import { api, base64, mutate, useResource } from "../api";
import type { ConfigModule, Extension, Project } from "../types";
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorBox,
  Field,
  Header,
  Loading,
  Menu,
  Modal,
  SearchInput,
  Tabs,
  Toggle,
  useUI,
} from "../ui";
import { TextEditor, useDirty } from "./Files";
export default function Extensions({
  page,
  server,
}: {
  page: string;
  server?: Server;
}) {
  return page === "plugin-configs" ? (
    <PluginSettings />
  ) : (
    <ExtensionManager server={server} />
  );
}
function ExtensionManager({ server }: { server?: Server }) {
  const caps = capabilities(server);
  const initial = new URLSearchParams(location.hash.split("?")[1]);
  const [type, setType] = useState(
      caps.hybrid
        ? initial.get("type") === "mod"
          ? "mod"
          : "plugin"
        : caps.mods
          ? "mod"
          : "plugin",
    ),
    [tab, setTab] = useState("installed"),
    [query, setQuery] = useState(initial.get("search") || ""),
    [search, setSearch] = useState(""),
    [category, setCategory] = useState("all"),
    [showIncompatible, setShowIncompatible] = useState(false),
    [project, setProject] = useState<Project | null>(null),
    [installIntent, setInstallIntent] = useState(false),
    [busy, setBusy] = useState(false);
  const resource = useResource<{ items: Extension[]; indexing?: boolean }>(
      `/api/v2/extensions?type=${type}`,
      5000,
    ),
    market = useResource<{ hits: Project[] }>(
      tab === "marketplace"
        ? `/api/v2/marketplace?query=${encodeURIComponent(search)}&type=${type}&category=${encodeURIComponent(category)}&incompatible=${showIncompatible}`
        : null,
    ),
    upload = useRef<HTMLInputElement>(null),
    { act, run, toast } = useUI();
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), 350);
    return () => clearTimeout(timer);
  }, [query]);
  const items = (resource.data?.items || []).filter((p) =>
    `${p.modrinth?.title || ""} ${p.name} ${p.filename}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const normalize = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
  function existing(project: Project) {
    return resource.data?.items.find(
      (p) =>
        p.projectId === project.project_id ||
        normalize(p.name) === normalize(project.title) ||
        normalize(p.name) === normalize(project.slug || ""),
    );
  }
  function installUrl() {
    act({
      title: `Install ${type} from URL`,
      description: "Use a direct HTTPS link to a trusted JAR file.",
      fields: [
        { name: "url", label: "Download URL", type: "url" },
        {
          name: "filename",
          label: "Filename (optional)",
          required: false,
          hint: "For example, my-plugin.jar",
        },
      ],
      submit: "Install",
      onSubmit: (v) => mutate(`/api/${type}s/install-url`, v),
      after: resource.reload,
    });
  }
  if (!caps.plugins && !caps.mods)
    return (
      <Card>
        <Empty
          title="This server does not support plugins or mods"
          detail="Create a server with software that supports the extensions you want to use."
        />
      </Card>
    );
  return (
    <>
        <input
          ref={upload}
          type="file"
          accept=".jar"
          multiple
          hidden
          onChange={async (e) => {
            const files = Array.from(e.target.files || []);
            setBusy(true);
            try {
              for (const file of files) {
                if (file.size > 35 * 1024 * 1024)
                  throw new Error(
                    "JAR uploads are limited to 35 MB. Use a direct URL for larger files.",
                  );
                await mutate(`/api/${type}s/upload`, {
                  filename: file.name,
                  contentBase64: await base64(file),
                });
              }
              toast("Uploaded. Restart the server to load the extension.");
            } catch (e) {
              toast((e as Error).message, "error");
            } finally {
              setBusy(false);
              await resource.reload();
              if (upload.current) upload.current.value = "";
            }
          }}
        />
      <div className="toolbar">
        {resource.data?.indexing && <span className="muted" role="status">Syncing metadata…</span>}
        <Tabs
          items={[
            ["installed", "Installed"],
            ["marketplace", "Marketplace"],
          ]}
          value={tab}
          onChange={(v) => {
            setTab(v);
            setQuery("");
            setSearch("");
          }}
        />
        {caps.hybrid && (
          <Select
            aria-label="Extension type"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="plugin">Plugins</option>
            <option value="mod">Mods</option>
          </Select>
        )}
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={`Search ${type}s…`}
        />
        {tab === "marketplace" && (
          <Select
            aria-label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {[
              "all",
              "utility",
              "optimization",
              "worldgen",
              "adventure",
              "decoration",
              "social",
            ].map((c) => (
              <option key={c} value={c}>
                {c === "all"
                  ? "All categories"
                  : c[0].toUpperCase() + c.slice(1)}
              </option>
            ))}
          </Select>
        )}
        <Menu label="Extension actions">
          <button onClick={() => upload.current?.click()} disabled={busy}>
            <Upload size={15} />
            Upload JAR
          </button>
          <button onClick={installUrl}>Install from URL</button>
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await run(
                () => mutate(`/api/${type}s/sync-index`),
                "Metadata sync queued.",
              );
              await resource.reload();
              setBusy(false);
            }}
          >
            Refresh metadata
          </button>
        </Menu>
      </div>
      {tab === "marketplace" && (
        <div className="compatibility-toggle">
          <Toggle
            label={`Show incompatible ${type}s`}
            checked={showIncompatible}
            onChange={setShowIncompatible}
          />
        </div>
      )}
      <ErrorBox
        error={tab === "installed" ? resource.error : market.error}
        retry={tab === "installed" ? resource.reload : market.reload}
      />
      {busy && <div className="notice">Working on your extension…</div>}
      {tab === "installed" ? (
        resource.loading ? (
          <Loading />
        ) : !items.length ? (
          <Card>
            <Empty
              title={`No ${query ? "matching" : `installed`} ${type}s`}
              detail="Explore the marketplace or upload a JAR file."
            >
              <Button
                onClick={() => {
                  setTab("marketplace");
                  setQuery("");
                }}
              >
                Browse marketplace
                <ArrowUpRight size={15} />
              </Button>
            </Empty>
          </Card>
        ) : (
          <div className="extension-grid" key={tab}>
            {items.map((p) => (
              <Card key={p.filename} className="extension-card">
                <div className="extension-heading">
                  <ExtensionIcon src={p.modrinth?.iconUrl} />
                  <div>
                    <h2>{p.modrinth?.title || p.name}</h2>
                    <small>{p.modrinth?.version || p.filename}</small>
                  </div>
                  <Menu label={`Actions for ${p.name}`}>
                    <button
                      onClick={() =>
                        act({
                          title: `${p.enabled ? "Disable" : "Enable"} ${p.name}?`,
                          description:
                            "The change applies after a server restart.",
                          submit: p.enabled ? "Disable" : "Enable",
                          onSubmit: () =>
                            mutate(`/api/${type}s/toggle`, {
                              filename: p.filename,
                            }),
                          after: resource.reload,
                        })
                      }
                    >
                      {p.enabled ? "Disable" : "Enable"}
                    </button>
                    <button
                      className="danger-text"
                      onClick={() =>
                        act({
                          title: `Remove ${p.name}?`,
                          description:
                            "Delete this JAR from the server. Its configuration folder is retained.",
                          danger: true,
                          submit: "Remove extension",
                          onSubmit: () =>
                            mutate(
                              `/api/${type}s/${encodeURIComponent(p.filename)}`,
                              undefined,
                              "DELETE",
                            ),
                          after: resource.reload,
                        })
                      }
                    >
                      Remove
                    </button>
                  </Menu>
                </div>
                <p className="muted extension-note">
                  {p.runtimeNote ||
                    "Restart the server to apply extension changes."}
                </p>
                <div className="extension-footer">
                  <Badge good={p.enabled}>
                    {p.runtimeLabel || (p.enabled ? "Enabled" : "Disabled")}
                  </Badge>
                  <span>{p.sizeMb} MB</span>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : market.loading ? (
        <Loading />
      ) : !market.data?.hits.length ? (
        <Empty
          title="No matching extensions"
          detail="Try another search or category."
        />
      ) : (
        <div className="extension-grid" key={tab}>
          {market.data.hits.map((p) => (
            <Card key={p.project_id} className="extension-card">
              <button
                className="extension-heading clickable"
                onClick={() => {
                  setInstallIntent(false);
                  setProject(p);
                }}
              >
                <ExtensionIcon src={p.icon_url} />
                <div>
                  <h2>{p.title}</h2>
                  <small>by {p.author}</small>
                </div>
                <ArrowUpRight size={16} />
              </button>
              <p className="extension-description">{p.description}</p>
              <div className="extension-footer">
                <span>
                  <Download size={14} />
                  {Intl.NumberFormat(undefined, { notation: "compact" }).format(
                    p.downloads,
                  )}
                </span>
                <div className="extension-actions">
                  <Button onClick={() => {
                    setInstallIntent(false);
                    setProject(p);
                  }}>Details</Button>
                  {existing(p) ? (
                    <Button className="installed-button" disabled><Check size={14} />Installed</Button>
                  ) : (
                    <Button kind="primary" onClick={() => {
                      setInstallIntent(true);
                      setProject(p);
                    }}><Download size={14} />Install</Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {project && (
        <ProjectDetails
          project={project}
          server={server}
          current={existing(project)}
          showIncompatible={showIncompatible}
          installIntent={installIntent}
          type={type}
          close={() => setProject(null)}
          installed={() => {
            void resource.reload();
          }}
        />
      )}
    </>
  );
}
function ExtensionIcon({ src }: { src?: string }) {
  return src ? (
    <img
      className="extension-icon"
      src={src}
      alt=""
      loading="lazy"
      onError={(e) => {
        e.currentTarget.src = "/icons/marketplace-fallback.svg";
        e.currentTarget.onerror = null;
      }}
    />
  ) : (
    <span className="extension-icon">
      <Package size={24} />
    </span>
  );
}
type Version = {
  id: string;
  name: string;
  version_number: string;
  game_versions: string[];
  loaders: string[];
  version_type: string;
};
function ProjectDetails({
  project,
  type,
  close,
  installed,
  server,
  current,
  showIncompatible,
  installIntent,
}: {
  project: Project;
  type: string;
  close: () => void;
  installed: () => void;
  server?: Server;
  current?: Extension;
  showIncompatible: boolean;
  installIntent: boolean;
}) {
  const installPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!installIntent) return;
    const frame = requestAnimationFrame(() => {
      installPanel.current?.focus({ preventScroll: true });
      installPanel.current?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [installIntent]);
  const resource = useResource<Version[]>(
      `/api/modrinth/project/${encodeURIComponent(project.project_id)}/versions`,
    ),
    details = useResource<{ body: string }>(
      `/api/modrinth/project/${encodeURIComponent(project.project_id)}`,
    ),
    [version, setVersion] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const { toast } = useUI(),
    engine = server?.software.toLowerCase() || "paper";
  const loaders = capabilities(server).loaders(type);
  const compatible = (resource.data || []).filter(
    (v) =>
      (!server || v.game_versions.includes(server.version)) &&
      v.loaders.some((l) => loaders.includes(l)),
  );
  const versions = showIncompatible ? resource.data || [] : compatible;
  const selected =
    versions.find((v) => v.id === version) ||
    compatible.find((v) => v.version_type === "release") ||
    compatible[0] || versions[0];
  const already =
    !!current &&
    (current.modrinth?.version === selected?.version_number ||
      current.version === selected?.version_number);
  async function install() {
    if (!selected || !compatible.includes(selected)) return;
    setBusy(true);
    setError("");
    try {
      await mutate("/api/modrinth/install", {
        projectId: project.project_id,
        projectTitle: project.title,
        targetType: type,
        versionId: selected.id,
      });
      installed();
      toast("Installed. Restart the server to load the extension.");
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={`${type === "mod" ? "Mod" : "Plugin"} details`} close={close} wide busy={busy} className="project-dialog">
      <div className="project-dialog-summary">
        <div className="project-summary-main">
          <div className="project-summary-title">
            <ExtensionIcon src={project.icon_url} />
            <h2>{project.title}</h2>
          </div>
          <p>{project.description}</p>
          <span>by {project.author} <span aria-hidden="true">·</span> {Intl.NumberFormat(undefined, { notation: "compact" }).format(project.downloads)} downloads</span>
        </div>
        {current && <Badge good>Installed</Badge>}
      </div>
      <div className="project-detail-layout">
        <article className="project-document" aria-label="About this extension">
          <h3 className="project-section-title">About this {type}</h3>
          <ErrorBox error={details.error} retry={details.reload} />
          {details.loading ? (
            <Loading />
          ) : (
            <Markdown>{details.data?.body || project.description}</Markdown>
          )}
        </article>
        <aside className="project-install" ref={installPanel} tabIndex={-1} aria-label="Install extension">
          <h3>
            {current ? "Installed on this server" : "Install on your server"}
          </h3>
          {current && (
            <Badge good={current.enabled}>
              {current.name} ·{" "}
              {current.modrinth?.version || current.version || "Installed"}
            </Badge>
          )}
          <div className="project-server-target"><small>Selected server</small><strong>{server?.name || "Your server"}</strong><span>{server?.software} {server?.version}</span></div>
          <Field label="Compatible version">
            <Select
              aria-label="Compatible extension version"
              value={selected?.id || ""}
              onChange={(e) => setVersion(e.target.value)}
              disabled={!versions.length}
            >
              {!versions.length && (
                <option value="">
                  {resource.loading
                    ? "Loading versions…"
                    : "No compatible releases"}
                </option>
              )}
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.version_number} · {v.version_type}
                  {!compatible.includes(v) ? " (incompatible)" : ""}
                </option>
              ))}
            </Select>
          </Field>
          {selected && (
            <small className="muted">
              {selected.loaders.join(" / ")} · Minecraft {server?.version}
            </small>
          )}
          <ErrorBox error={error || resource.error} />
          {!resource.loading && !versions.length && (
            <p className="notice">
              This project has no published release matching this server’s
              software and Minecraft version.
            </p>
          )}
          <Button
            kind="primary"
            busy={busy}
            disabled={!selected || already || !compatible.includes(selected)}
            onClick={install}
          >
            <Download size={16} />
            {already
              ? "Version installed"
              : current
                ? "Install selected version"
                : `Install ${type}`}
          </Button>
          <small className="muted">
            Restart the server after installation.
          </small>
        </aside>
      </div>
      <div className="modal-footer">
        <Button onClick={close} disabled={busy}>
          Close
        </Button>
      </div>
    </Modal>
  );
}
function PluginSettings() {
  const resource = useResource<{ modules: ConfigModule[] }>(
      "/api/plugin-configs/modules",
    ),
    [selected, setSelected] = useState<ConfigModule | null>(null),
    [query, setQuery] = useState(""),
    [editor, setEditor] = useState<{ path: string; content: string } | null>(
      null,
    );
  const { run } = useUI();
  return (
    <>
      <Header
        title="Plugin settings"
        description="Configure installed plugins using their supported settings."
      />
      <ErrorBox error={resource.error} retry={resource.reload} />
      {selected ? (
        <>
          <Button
            className="back-link"
            onClick={() => {
              if (
                window.dispatchEvent(
                  new Event("panel:navigate", { cancelable: true }),
                )
              )
                setSelected(null);
            }}
          >
            <ArrowLeft size={15} />
            All plugins
          </Button>
          <ModuleForm
            key={selected.id}
            module={selected}
            saved={resource.reload}
            edit={() =>
              void run(
                async () =>
                  setEditor(
                    await api<{ path: string; content: string }>(
                      `/api/files/read?path=${encodeURIComponent(selected.configFile)}`,
                    ),
                  ),
                "",
              )
            }
          />
        </>
      ) : (
        <>
          <div className="toolbar">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search plugin settings…"
            />
          </div>
          {resource.loading ? (
            <Loading />
          ) : (
            <div className="plugin-settings-grid">
              {resource.data?.modules
                .filter((m) =>
                  m.name.toLowerCase().includes(query.toLowerCase()),
                )
                .map((m) => (
                  <button
                    className="card module-card"
                    key={m.id}
                    onClick={() => setSelected(m)}
                  >
                    <span className="large-icon">
                      <SlidersHorizontal size={22} />
                    </span>
                    <span>
                      <h2>{m.name}</h2>
                      <p>{m.description}</p>
                      <small>{m.configFile}</small>
                    </span>
                    <ArrowUpRight size={17} />
                  </button>
                ))}
            </div>
          )}
          {!resource.loading && !resource.data?.modules.length && (
            <Card>
              <Empty
                title="No supported plugin settings"
                detail="Configuration forms appear here when supported plugins create their config files. Other configuration files can be edited from Files."
              />
            </Card>
          )}
        </>
      )}
      {editor && (
        <TextEditor
          file={editor}
          close={() => setEditor(null)}
          saved={() => {
            setSelected(null);
            void resource.reload();
          }}
        />
      )}
    </>
  );
}
function ModuleForm({
  module: m,
  saved,
  edit,
}: {
  module: ConfigModule;
  saved: () => Promise<void>;
  edit: () => void;
}) {
  const [values, setValues] = useState(m.values),
    [original, setOriginal] = useState(m.values),
    [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(values) !== JSON.stringify(original);
  useDirty(dirty);
  const { run } = useUI();
  return (
    <Card>
      <div className="card-heading">
        <div>
          <h2>{m.name}</h2>
          <small className="muted">{m.configFile}</small>
        </div>
        <Button
          onClick={() => {
            if (
              !dirty ||
              window.confirm(
                "Open the saved file? Your unsaved form changes will remain here.",
              )
            )
              edit();
          }}
        >
          Text editor
        </Button>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          if (
            await run(
              () =>
                mutate("/api/plugin-configs/save", { moduleId: m.id, values }),
              "Plugin settings saved. Some changes require a restart.",
            )
          ) {
            setOriginal(values);
            await saved();
          }
          setBusy(false);
        }}
      >
        <div className="properties-grid">
          {m.fields.map((f) => {
            const value = values[f.key] ?? f.default ?? "";
            const change = (v: string | number | boolean) =>
              setValues((old) => ({ ...old, [f.key]: v }));
            return f.type === "boolean" ? (
              <Toggle
                key={f.key}
                label={f.label}
                detail={f.description}
                checked={value === true || value === "true"}
                onChange={change}
              />
            ) : (
              <Field key={f.key} label={f.label} hint={f.description}>
                {f.options ? (
                  <Select
                    value={String(value)}
                    onChange={(e) => change(e.target.value)}
                  >
                    {f.options.map((o) => (
                      <option
                        key={typeof o === "string" ? o : o.value}
                        value={typeof o === "string" ? o : o.value}
                      >
                        {typeof o === "string" ? o : o.label}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <input
                    type={
                      ["number", "range"].includes(f.type) ? "number" : "text"
                    }
                    min={f.min}
                    max={f.max}
                    value={String(value)}
                    onChange={(e) =>
                      change(
                        ["number", "range"].includes(f.type)
                          ? Number(e.target.value)
                          : e.target.value,
                      )
                    }
                  />
                )}
              </Field>
            );
          })}
        </div>
        <div className="settings-save">
          <Button type="submit" kind="primary" disabled={!dirty} busy={busy}>
            <Save size={15} />
            Save settings
          </Button>
        </div>
      </form>
    </Card>
  );
}
