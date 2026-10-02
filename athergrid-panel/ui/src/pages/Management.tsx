import { Select } from "../Select";
import PlayerFace from "../PlayerFace";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  Box,
  Cpu,
  FileText,
  Globe,
  HardDrive,
  Save,
  Shield,
  Users,
} from "lucide-react";
import { apiUrl, bytes, date, mutate, ram, title, useResource } from "../api";
import type {
  Core,
  Hardware as HardwareData,
  Players as PlayersData,
  Server,
  Software as SoftwareData,
  World,
} from "../types";
import {
  Badge,
  Button,
  Card,
  CopyButton,
  Empty,
  ErrorBox,
  Field,
  Header,
  Loading,
  Menu,
  Modal,
  Refresh,
  SearchInput,
  Tabs,
  Toggle,
  useUI,
} from "../ui";
import { useDirty } from "./Files";
export default function Management({
  page,
  server,
}: {
  page: string;
  server: Server;
}) {
  switch (page) {
    case "logs":
      return <Logs />;
    case "players":
      return <Players server={server} />;
    case "backups":
      return <Backups />;
    case "worlds":
      return <Worlds />;
    case "hardware":
      return <Hardware />;
    case "ports":
      return <Ports />;
    case "properties":
      return <Properties />;
    case "software":
      return <Empty title="Software has moved to Server settings" />;
    default:
      return <Empty title="Page not found" />;
  }
}
function Logs() {
  const resource = useResource<{ files: { name: string; size: number }[] }>(
    "/api/server/logs",
  );
  const [name, setName] = useState(""),
    [query, setQuery] = useState("");
  const content = useResource<{ content: string; truncated: boolean }>(
    name ? `/api/server/logs/read?name=${encodeURIComponent(name)}` : null,
  );
  useEffect(() => {
    if (resource.data && !name) setName(resource.data.files[0]?.name || "");
  }, [resource.data]);
  return (
    <div className="console-page">
      <Header title="Logs" description="Read and download server log archives.">
        <Refresh
          onClick={() => {
            void resource.reload();
            void content.reload();
          }}
        />
      </Header>
      <ErrorBox
        error={resource.error || content.error}
        retry={resource.reload}
      />
      <section className="console-panel">
        <div className="console-toolbar">
          <Select
            value={name}
            aria-label="Log archive"
            onChange={(e) => setName(e.target.value)}
          >
            {resource.data?.files.map((f) => (
              <option key={f.name} value={f.name}>
                {f.name} · {bytes(f.size)}
              </option>
            ))}
          </Select>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search logs…"
          />
          {name && (
            <a
              className="button"
              href={apiUrl(
                `/api/server/logs/read?name=${encodeURIComponent(name)}&download=1`,
              )}
              download
            >
              <ArrowDownToLine size={16} />
              <span className="desktop-text">Download</span>
            </a>
          )}
        </div>
        {resource.loading || content.loading ? (
          <Loading />
        ) : !name ? (
          <Empty
            title="No logs yet"
            detail="Start the server to create a log."
          />
        ) : (
          <pre className="console-output wrap">
            {content.data?.content
              .split("\n")
              .filter((l) => l.toLowerCase().includes(query.toLowerCase()))
              .join("\n") || "No matching lines."}
          </pre>
        )}
        {content.data?.truncated && (
          <div className="list-footer">
            Showing the last 4 MB. Download for the full log.
          </div>
        )}
      </section>
    </div>
  );
}
function Players({ server }: { server: Server }) {
  const resource = useResource<PlayersData>("/api/players"),
    [query, setQuery] = useState(
      new URLSearchParams(location.hash.split("?")[1]).get("search") || "",
    ),
    [tab, setTab] = useState(
      new URLSearchParams(location.hash.split("?")[1]).has("search")
        ? "all"
        : "online",
    ),
    [inspect, setInspect] = useState("");
  const { act } = useUI();
  function action(action: string, player?: string) {
    act({
      title: `${title(action)}${player ? ` · ${player}` : ""}`,
      description:
        action === "op"
          ? "Give this player operator privileges on the Minecraft server."
          : undefined,
      fields: [
        ...(!player ? [{ name: "player", label: "Minecraft username" }] : []),
        ...(["ban", "kick"].includes(action)
          ? [{ name: "reason", label: "Reason", required: false }]
          : []),
        ...(action === "gamemode"
          ? [
              {
                name: "gamemode",
                label: "Game mode",
                options: [
                  ["survival", "Survival"],
                  ["creative", "Creative"],
                  ["adventure", "Adventure"],
                  ["spectator", "Spectator"],
                ] as [string, string][],
              },
            ]
          : []),
      ],
      submit: "Apply",
      danger: ["ban", "kick", "op"].includes(action),
      onSubmit: (v) =>
        mutate("/api/players/action", {
          ...v,
          action,
          player: player || v.player,
        }),
      after: resource.reload,
    });
  }
  const known = useResource<{ names: string[] }>(
    tab === "all" ? "/api/v2/players/known" : null,
  );
  const data = resource.data;
  const names = data
    ? (tab === "all"
        ? [...new Set([...(known.data?.names || []), ...data.online])]
        : tab === "online"
          ? data.online
          : tab === "ops"
            ? data.ops.map((p) => p.name)
            : tab === "whitelist"
              ? data.whitelist
              : data.banned.map((p) => p.name)
      ).filter((n) => n.toLowerCase().includes(query.toLowerCase()))
    : [];
  return (
    <>
      <Header
        title="Players"
        description={
          data
            ? `${data.onlineCount} / ${data.maxPlayers} players online`
            : "Manage your community and server access."
        }
      >
        <CopyButton value={server.domain} />
        <Refresh onClick={resource.reload} />
        <Menu>
          <button onClick={() => action("whitelist-add")}>
            Add to whitelist
          </button>
          <button onClick={() => action("op")}>Add operator</button>
          <button onClick={() => action("ban")}>Ban player</button>
        </Menu>
      </Header>
      <ErrorBox error={resource.error} retry={resource.reload} />
      <div className="toolbar">
        <Tabs
          items={[
            ["all", "All players"],
            ["online", "Online"],
            ["ops", "Operators"],
            ["whitelist", "Whitelist"],
            ["banned", "Banned"],
          ]}
          value={tab}
          onChange={setTab}
        />
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search players…"
        />
      </div>
      {tab === "whitelist" && data && (
        <Card className="compact-card">
          <Toggle
            label="Whitelist enabled"
            detail="Only allow players on the whitelist to join."
            checked={data.whitelistEnabled}
            onChange={(v) =>
              act({
                title: v ? "Enable whitelist?" : "Disable whitelist?",
                submit: "Apply",
                onSubmit: () =>
                  mutate("/api/players/action", {
                    action: v ? "whitelist-on" : "whitelist-off",
                  }),
                after: resource.reload,
              })
            }
          />
        </Card>
      )}
      {resource.loading ? (
        <Loading />
      ) : !names.length ? (
        <Card>
          <Empty
            title={
              query
                ? "No matching players"
                : tab === "online"
                  ? "No players online"
                  : `No ${tab === "ops" ? "operators" : tab === "whitelist" ? "whitelisted players" : "banned players"}`
            }
            detail={
              tab === "online"
                ? "Share the server address and invite someone to join."
                : undefined
            }
          />
        </Card>
      ) : (
        <Card className="user-list">
          {names.map((name) => (
            <div key={name} className="user-row">
              <PlayerFace name={name} />
              <span>
                <strong>{name}</strong>
                <small>
                  {tab === "banned"
                    ? data?.banned.find((p) => p.name === name)?.reason
                    : tab === "ops"
                      ? "Operator"
                      : tab === "online"
                        ? "Playing now"
                        : tab === "all"
                          ? data?.online.includes(name)
                            ? "Playing now"
                            : "Offline"
                          : "Allowed to join"}
                </small>
              </span>
              <Menu label={`Actions for ${name}`}>
                {tab === "online" && (
                  <>
                    <button onClick={() => setInspect(name)}>
                      Inspect inventory
                    </button>
                    <button onClick={() => action("gamemode", name)}>
                      Change game mode
                    </button>
                    <button onClick={() => action("kick", name)}>Kick</button>
                  </>
                )}
                {tab === "banned" ? (
                  <button onClick={() => action("pardon", name)}>Unban</button>
                ) : (
                  <button onClick={() => action("ban", name)}>Ban</button>
                )}
                <button
                  onClick={() => action(tab === "ops" ? "deop" : "op", name)}
                >
                  {tab === "ops" ? "Remove operator" : "Make operator"}
                </button>
                <button
                  onClick={() =>
                    action(
                      tab === "whitelist"
                        ? "whitelist-remove"
                        : "whitelist-add",
                      name,
                    )
                  }
                >
                  {tab === "whitelist"
                    ? "Remove from whitelist"
                    : "Add to whitelist"}
                </button>
              </Menu>
            </div>
          ))}
        </Card>
      )}
      {inspect && <Inventory player={inspect} close={() => setInspect("")} />}
    </>
  );
}
type InventoryItem = { slot: number; name: string; count: number };
function Inventory({ player, close }: { player: string; close: () => void }) {
  const resource = useResource<{
    health: number;
    food: number;
    xp: number;
    main: (InventoryItem | null)[];
    hotbar: (InventoryItem | null)[];
    armor: Record<string, InventoryItem | null>;
    offhand: InventoryItem | null;
  }>(`/api/players/inventory?player=${encodeURIComponent(player)}`);
  const data = resource.data;
  return (
    <Modal title={`${player} ? Inventory`} close={close} wide>
      <div className="modal-body">
        <ErrorBox error={resource.error} />
        {resource.loading ? (
          <Loading />
        ) : (
          data && (
            <>
              <div className="inline-meta">
                <Badge>Health {data.health} / 20</Badge>
                <Badge>Food {data.food} / 20</Badge>
                <Badge>Level {data.xp}</Badge>
              </div>
              <div className="inventory-grid">
                {[...(data.main || []), ...(data.hotbar || [])].map(
                  (item, i) => (
                    <div key={i} title={item?.name || "Empty slot"}>
                      <small>{i < 27 ? "Inventory" : "Hotbar"}</small>
                      {item && (
                        <>
                          <span>{item.name}</span>
                          <strong>?{item.count}</strong>
                        </>
                      )}
                    </div>
                  ),
                )}
              </div>
              <div className="detail-list">
                {Object.entries({ ...data.armor, offhand: data.offhand }).map(
                  ([slot, item]) => (
                    <div key={slot}>
                      <span>{title(slot)}</span>
                      <strong>{item?.name || "Empty"}</strong>
                    </div>
                  ),
                )}
              </div>
            </>
          )
        )}
      </div>
    </Modal>
  );
}
function Backups() {
  const resource = useResource<{
    backups: { name: string; sizeMb: string; createdAt: string }[];
  }>("/api/backups", 5000);
  const [query, setQuery] = useState("");
  const { act } = useUI();
  const backups =
    resource.data?.backups.filter((b) =>
      b.name.toLowerCase().includes(query.toLowerCase()),
    ) || [];
  return (
    <>
      <Header
        title="Backups"
        description="Keep a safe copy of your server and worlds."
      >
        <Refresh onClick={resource.reload} />
        <Button
          kind="primary"
          onClick={() =>
            act({
              title: "Create backup",
              description:
                "Back up worlds, plugins, configuration, player lists and server software. You can follow progress in Tasks.",
              submit: "Create backup",
              onSubmit: () => mutate("/api/backups/create"),
              after: resource.reload,
            })
          }
        >
          + Create backup
        </Button>
      </Header>
      <ErrorBox error={resource.error} retry={resource.reload} />
      <div className="toolbar">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search backups…"
        />
        <span className="muted">{backups.length} archives</span>
      </div>
      <Card className="backup-list">
        {resource.loading ? (
          <Loading />
        ) : !backups.length ? (
          <Empty
            title="No backups found"
            detail="Create a backup before making changes to your server."
          />
        ) : (
          backups.map((b) => (
            <div key={b.name} className="backup-row">
              <span className="file-symbol">
                <HardDrive size={19} />
              </span>
              <span className="backup-name">
                <strong title={b.name}>{b.name}</strong>
                <small>
                  {b.name.startsWith("server_backup_") ? "Full server" : "Legacy partial backup"} · {b.sizeMb} MB · {date(b.createdAt)}
                </small>
              </span>
              <span className="backup-size">{b.sizeMb} MB</span>
              <span className="backup-date">{date(b.createdAt)}</span>
              <Menu label={`Actions for ${b.name}`}>
                <a
                  href={apiUrl(
                    `/api/backups/download/${encodeURIComponent(b.name)}`,
                  )}
                  download
                >
                  <ArrowDownToLine size={15} />
                  Download
                </a>
                <button
                  onClick={() =>
                    act({
                      title: "Restore backup?",
                      description: `Restore ${b.name}. Stop the Minecraft server first. Existing files will be replaced by this archive.`,
                      danger: true,
                      submit: "Restore backup",
                      onSubmit: () =>
                        mutate("/api/backups/restore", { name: b.name }),
                      after: resource.reload,
                    })
                  }
                >
                  Restore
                </button>
                <button
                  className="danger-text"
                  onClick={() =>
                    act({
                      title: "Delete backup?",
                      description: `Permanently remove ${b.name}.`,
                      danger: true,
                      submit: "Delete backup",
                      onSubmit: () =>
                        mutate(
                          `/api/backups/${encodeURIComponent(b.name)}`,
                          undefined,
                          "DELETE",
                        ),
                      after: resource.reload,
                    })
                  }
                >
                  Delete
                </button>
              </Menu>
            </div>
          ))
        )}
      </Card>
    </>
  );
}
function Worlds() {
  const resource = useResource<{ worlds: World[] }>("/api/worlds");
  const { act } = useUI();
  return (
    <>
      <Header title="Worlds" description="Your worlds and their dimensions.">
        <Refresh onClick={resource.reload} />
        <Button
          kind="primary"
          onClick={() =>
            act({
              title: "Create world",
              description:
                "Creates a world folder. Set it active and restart the server to generate its terrain.",
              fields: [
                {
                  name: "name",
                  label: "World name",
                  hint: "2–32 letters, numbers, underscores or hyphens.",
                },
              ],
              onSubmit: (v) => mutate("/api/worlds/create", v),
              after: resource.reload,
            })
          }
        >
          + New world
        </Button>
      </Header>
      <ErrorBox error={resource.error} retry={resource.reload} />
      {resource.loading ? (
        <Loading />
      ) : !resource.data?.worlds.length ? (
        <Empty
          title="No worlds yet"
          detail="Start the server to generate a world."
        />
      ) : (
        <div className="world-grid">
          {resource.data.worlds.map((world) => (
            <Card className="world-card" key={world.name}>
              <div className="world-heading">
                <span className="large-icon">
                  <Globe size={24} />
                </span>
                <div>
                  <h2>{world.name}</h2>
                  <small className="muted">{world.sizeMb} MB total</small>
                </div>
                {world.isActive ? (
                  <Badge>Default</Badge>
                ) : (
                  <Button
                    onClick={() =>
                      act({
                        title: `Use ${world.name}?`,
                        description:
                          "This changes the default world on the next server restart.",
                        submit: "Set default",
                        onSubmit: () =>
                          mutate("/api/worlds/set-active", {
                            worldName: world.name,
                          }),
                        after: resource.reload,
                      })
                    }
                  >
                    Set default
                  </Button>
                )}
              </div>
              <div className="dimension-list">
                {world.dimensions.map((d) => (
                  <div key={d.type}>
                    <span>
                      <strong>{d.name}</strong>
                      <small>
                        {d.exists ? `${d.sizeMb} MB` : "Not generated"}
                      </small>
                    </span>
                    {d.type !== "overworld" && d.exists && (
                      <Button
                        kind="quiet"
                        onClick={() =>
                          act({
                            title: `Reset ${d.name}?`,
                            description:
                              "Stop the Minecraft server first. This dimension will regenerate on the next visit; the existing dimension is archived on disk.",
                            danger: true,
                            submit: "Reset dimension",
                            onSubmit: () =>
                              mutate("/api/worlds/reset-dimension", {
                                worldName: world.name,
                                dimension: d.type,
                              }),
                            after: resource.reload,
                          })
                        }
                      >
                        Reset
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
function Hardware() {
  const resource = useResource<HardwareData>("/api/server/hardware");
  return (
    <>
      <Header
        title="Hardware"
        description="Allocate the resources your server needs."
      />
      <ErrorBox error={resource.error} retry={resource.reload} />
      {resource.loading ? (
        <Loading />
      ) : (
        resource.data && <HardwareForm initial={resource.data} />
      )}
    </>
  );
}
const formatAllocationRam = (mb: number) =>
  mb >= 1024 ? `${Number((mb / 1024).toFixed(2))} GB` : `${mb} MB`;
function HardwareForm({ initial: d }: { initial: HardwareData }) {
  const [threads, setThreads] = useState(d.threads),
    [minMb, setMin] = useState(d.currentMinMb),
    [maxMb, setMax] = useState(d.currentMaxMb),
    [saved, setSaved] = useState(
      [d.threads, d.currentMinMb, d.currentMaxMb].join(),
    ),
    [busy, setBusy] = useState(false);
  const { run } = useUI();
  const dirty = [threads, minMb, maxMb].join() !== saved;
  useDirty(dirty);
  return (
    <div className="hardware-layout">
      <Card>
        <div className="card-heading">
          <h2>Server allocation</h2>
          <Cpu size={18} />
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const ok = await run(
              () => mutate("/api/server/hardware", { threads, minMb, maxMb }),
              "Allocation saved. Applies on the next server start.",
            );
            if (ok) setSaved([threads, minMb, maxMb].join());
            setBusy(false);
          }}
        >
          {[
            {
              name: "CPU threads",
              value: threads,
              change: setThreads,
              min: 1,
              max: d.cpuThreads,
              step: 1,
              format: (n: number) => `${n} / ${d.cpuThreads}`,
            },
            {
              name: "Starting RAM",
              value: minMb,
              change: (next: number) => {
                setMin(next);
                setMax((current) => Math.max(current, next));
              },
              min: 512,
              max: d.maxAllowedMb,
              step: 256,
              format: formatAllocationRam,
            },
            {
              name: "Maximum RAM",
              value: maxMb,
              change: (next: number) => {
                setMax(next);
                setMin((current) => Math.min(current, next));
              },
              min: 512,
              max: d.maxAllowedMb,
              step: 256,
              format: formatAllocationRam,
            },
          ].map((f) => (
            <div className="allocation-control" key={f.name}>
              <label>
                <span>{f.name}</span>
                <strong>{f.format(f.value)}</strong>
                <input
                  aria-label={f.name}
                  type="range"
                  min={f.min}
                  max={Math.max(f.min, f.max)}
                  step={f.step}
                  value={f.value}
                  onChange={(e) => f.change(Number(e.target.value))}
                />
              </label>
              <div className="range-labels">
                <span>{f.format(f.min)}</span>
                <span>{f.format(f.max)}</span>
              </div>
            </div>
          ))}
          <small className="muted">
            Starting RAM cannot exceed maximum RAM; the paired slider adjusts
            automatically.
          </small>
          <div className="settings-save">
            <Button
              kind="primary"
              type="submit"
              busy={busy}
              disabled={!dirty || d.maxAllowedMb < 512}
            >
              <Save size={15} />
              Save allocation
            </Button>
            <small className="muted">Applies on next start</small>
          </div>
        </form>
      </Card>
      <Card>
        <div className="card-heading">
          <h2>VPS capacity</h2>
          <HardDrive size={18} />
        </div>
        <div className="detail-list">
          <div>
            <span>CPU threads</span>
            <strong>{d.cpuThreads}</strong>
          </div>
          <div>
            <span>Total memory</span>
            <strong>{ram(d.totalMb)}</strong>
          </div>
          <div>
            <span>System reserve</span>
            <strong>{ram(d.reserveMb)}</strong>
          </div>
          {Boolean(d.reservedByOthersMb) && (
            <div>
              <span>Other servers</span>
              <strong>{ram(d.reservedByOthersMb)}</strong>
            </div>
          )}
          <div>
            <span>Available to this server</span>
            <strong>{ram(d.maxAllowedMb)}</strong>
          </div>
        </div>
        <p className="muted">
          Starting RAM is the initial Java heap. It can grow up to your maximum
          allocation as players join.
        </p>
      </Card>
    </div>
  );
}
function Ports() {
  const resource = useResource<{
    host: string;
    ports: {
      port: number;
      protocol: string;
      name: string;
      service: string;
      isDefault: boolean;
      status: string;
      note: string;
    }[];
  }>("/api/ports");
  const { act } = useUI();
  return (
    <>
      <Header
        title="Network & ports"
        description="Connection details and port allocations."
      >
        <Refresh onClick={resource.reload} />
        <Button
          kind="primary"
          onClick={() =>
            act({
              title: "Allocate port",
              description:
                "Reserves a port in the panel. Configure your plugin or service to listen on it.",
              fields: [
                { name: "name", label: "Name" },
                {
                  name: "port",
                  label: "Port",
                  type: "number",
                  min: 1024,
                  max: 65535,
                },
                {
                  name: "protocol",
                  label: "Protocol",
                  options: [
                    ["TCP", "TCP"],
                    ["UDP", "UDP"],
                  ],
                },
                { name: "service", label: "Service", required: false },
              ],
              onSubmit: (v) =>
                mutate("/api/ports", { ...v, port: Number(v.port) }),
              after: resource.reload,
            })
          }
        >
          + Allocate port
        </Button>
      </Header>
      <ErrorBox error={resource.error} retry={resource.reload} />
      {resource.data && (
        <div className="toolbar">
          <Globe size={17} />
          <CopyButton value={resource.data.host} />
        </div>
      )}
      {resource.loading ? (
        <Loading />
      ) : (
        <div className="ports-grid">
          {resource.data?.ports.map((p) => (
            <Card key={`${p.port}-${p.protocol}`} className="port-entry">
              <div className="port-entry-main">
                <div className="port-entry-identity">
                  <h2>{p.name}</h2>
                  <div className="port-number">
                    {p.port}
                    <span>{p.protocol}</span>
                  </div>
                </div>
                <div className="port-entry-actions">
                  <Badge good={p.status === "Listening"}>
                    {p.status === "Allocated" ? "Not listening" : p.status}
                  </Badge>
                  {!p.isDefault && (
                    <Menu label={`Actions for port ${p.port}`}>
                      <button
                        onClick={() =>
                          act({
                            title: `Remove port ${p.port}?`,
                            description: "Removes the allocation from the panel.",
                            danger: true,
                            submit: "Remove allocation",
                            onSubmit: () =>
                              mutate(`/api/ports/${p.port}`, undefined, "DELETE"),
                            after: resource.reload,
                          })
                        }
                      >
                        Remove allocation
                      </button>
                    </Menu>
                  )}
                </div>
              </div>
              <div className="port-entry-meta">
                <span>{p.service}</span>
                {p.note && <span className="port-note">{p.note}</span>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
const propertyGroups: Record<string, string[]> = {
  General: [
    "motd",
    "maxPlayers",
    "difficulty",
    "gamemode",
    "hardcore",
    "pvp",
    "allowFlight",
    "forceGamemode",
    "pauseWhenEmpty",
  ],
  Access: [
    "onlineMode",
    "whiteList",
    "enforceWhitelist",
    "spawnProtection",
    "playerIdleTimeout",
    "opPermissionLevel",
  ],
  World: ["levelSeed", "generateStructures", "levelType"],
  Performance: [
    "viewDistance",
    "simulationDistance",
    "entityBroadcastRangePercentage",
    "networkCompressionThreshold",
    "maxTickTime",
    "syncChunkWrites",
  ],
};
const propertyLabels: Record<string, string> = {
  motd: "Server message (MOTD)",
  pvp: "Player versus player",
  maxPlayers: "Maximum players",
  whiteList: "Whitelist",
  onlineMode: "Verify player accounts",
  pauseWhenEmpty: "Pause when empty (seconds)",
  maxTickTime: "Maximum tick time (ms)",
  levelSeed: "World seed",
  levelType: "World type",
};
function Properties() {
  const resource =
    useResource<Record<string, string | boolean | number>>("/api/config");
  return (
    <>
      <Header
        title="Server properties"
        description="Fine-tune gameplay, access, and performance."
      />
      <ErrorBox error={resource.error} retry={resource.reload} />
      {resource.loading ? (
        <Loading />
      ) : (
        resource.data && <PropertiesForm initial={resource.data} />
      )}
    </>
  );
}
function PropertiesForm({
  initial,
}: {
  initial: Record<string, string | boolean | number>;
}) {
  const [values, setValues] = useState(initial),
    [saved, setSaved] = useState(initial),
    [group, setGroup] = useState("General"),
    [query, setQuery] = useState(
      new URLSearchParams(location.hash.split("?")[1]).get("search") || "",
    ),
    [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(values) !== JSON.stringify(saved);
  useDirty(dirty);
  const { run } = useUI();
  function change(key: string, value: string | number | boolean) {
    setValues((s) => ({ ...s, [key]: value }));
  }
  return (
    <>
      <div className="toolbar">
        <Tabs
          value={group}
          onChange={setGroup}
          items={Object.keys(propertyGroups).map((g) => [g, g])}
        />
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search properties…"
        />
      </div>
      <form
        onSubmit={async (e: FormEvent) => {
          e.preventDefault();
          setBusy(true);
          const patch = Object.fromEntries(
            Object.entries(values).filter(([k, v]) => v !== saved[k]),
          );
          if (
            await run(
              () => mutate("/api/config", patch),
              "Properties saved. Restart the server to apply changes.",
            )
          )
            setSaved(values);
          setBusy(false);
        }}
      >
        <Card>
          <div className="properties-grid">
            {(query
              ? Object.values(propertyGroups).flat()
              : propertyGroups[group]
            )
              .filter((key) =>
                (propertyLabels[key] || title(key))
                  .toLowerCase()
                  .includes(query.toLowerCase()),
              )
              .map((key) =>
                typeof values[key] === "boolean" ? (
                  <Toggle
                    key={key}
                    label={propertyLabels[key] || title(key)}
                    checked={values[key] as boolean}
                    onChange={(v) => change(key, v)}
                  />
                ) : (
                  <Field key={key} label={propertyLabels[key] || title(key)}>
                    {key === "difficulty" || key === "gamemode" ? (
                      <Select
                        value={String(values[key])}
                        onChange={(e) => change(key, e.target.value)}
                      >
                        {(key === "difficulty"
                          ? ["peaceful", "easy", "normal", "hard"]
                          : ["survival", "creative", "adventure", "spectator"]
                        ).map((v) => (
                          <option key={v} value={v}>
                            {title(v)}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <input
                        value={String(values[key] ?? "")}
                        type={
                          typeof values[key] === "number" ? "number" : "text"
                        }
                        onChange={(e) =>
                          change(
                            key,
                            typeof initial[key] === "number"
                              ? Number(e.target.value)
                              : e.target.value,
                          )
                        }
                      />
                    )}
                  </Field>
                ),
              )}
          </div>
        </Card>
        <div className="save-bar">
          <small className="muted">
            {dirty
              ? "You have unsaved changes."
              : "Changes apply after a server restart."}
          </small>
          <Button type="submit" kind="primary" disabled={!dirty} busy={busy}>
            <Save size={15} />
            Save properties
          </Button>
        </div>
      </form>
    </>
  );
}
