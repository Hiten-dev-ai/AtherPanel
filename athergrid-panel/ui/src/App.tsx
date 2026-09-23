import { MetricsProvider, useMetrics } from "./metrics";
import GlobalSearch from "./GlobalSearch";
import { dismissSearchHistory } from "./searchHistory";
import ThemeButton from "./ThemeButton";
import PwaWelcome from "./PwaWelcome";
import { isStandalone } from "./pwa";
import { detachPush, usePowerNotifications, type PowerJob } from "./Notifications";
import NotificationCenter from "./NotificationCenter";
import ServerAvatar from "./ServerAvatar";
import SoftwareIcon from "./SoftwareIcon";
import { Tabs } from "./ui";
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Activity,
  ArrowLeft,
  Box,
  ChevronRight,
  Cpu,
  DatabaseBackup,
  Eye,
  EyeOff,
  FileText,
  Folder,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Play,
  Power,
  RotateCw,
  Search,
  Server as ServerIcon,
  Settings as SettingsIcon,
  SlidersHorizontal,
  Square,
  Terminal,
  Users,
  X,
} from "lucide-react";
import { api, mutate, ram, selectServer, useResource } from "./api";
import type { Preferences, Server, Status, User } from "./types";
import {
  Badge,
  Button,
  Card,
  CopyButton,
  Empty,
  ErrorBox,
  Field,
  Header,
  IconButton,
  Loading,
  Modal,
  Refresh,
  SearchInput,
  useUI,
} from "./ui";
const ServerSettings = lazy(() => import("./pages/ServerSettings"));
const Resources = lazy(() => import("./pages/Resources"));
const Recovery = lazy(() => import("./pages/Recovery"));
const CreateServer = lazy(() => import("./pages/CreateServer"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Console = lazy(() => import("./pages/Console"));
const Files = lazy(() => import("./pages/Files"));
const Settings = lazy(() => import("./pages/Settings"));
const Management = lazy(() => import("./pages/Management"));
const Extensions = lazy(() => import("./pages/Extensions"));

const navigation = [
  ["dashboard", "Dashboard", LayoutDashboard],
  ["console", "Console", Terminal],
  ["server-settings", "Server settings", SettingsIcon],
  ["resources", "Resources", Activity],
  ["files", "Files", Folder],
  ["players", "Players", Users],
  ["plugins", "Plugins / Mods", Package],
  ["worlds", "Worlds & backup", Globe],
  ["logs", "Logs", FileText],
] as const;
export function applyPreferences(p: Preferences) {
  const root = document.documentElement;
  root.dataset.theme =
    p.theme === "system"
      ? matchMedia("(prefers-color-scheme: light)").matches
        ? "light"
        : "dark"
      : p.theme;
  root.dataset.accent = p.accent;
  root.dataset.density = p.density;
  root.dataset.motion = p.reducedMotion ? "reduced" : "normal";
}
function hash() {
  const value = location.hash.slice(1) || "servers";
  const aliases: Record<string, string> = {
    software: "server-settings/software",
    properties: "server-settings/properties",
    hardware: "server-settings/hardware",
    ports: "server-settings/ports",
    "plugin-configs": "server-settings/plugin-configs",
    backups: "worlds/backups",
  };
  return aliases[value] || value;
}
export default function App() {
  const [browserVisitAccepted, setBrowserVisitAccepted] = useState(isStandalone);
  const [user, setUser] = useState<User | null>(null),
    [ready, setReady] = useState(false),
    [initialError, setInitialError] = useState(""),
    [route, setRoute] = useState(hash),
    [server, setServer] = useState<Server | null>(null),
    [drawer, setDrawer] = useState(false),
    [navSearch, setNavSearch] = useState("");
  const lastPage = useRef("dashboard"),
    sidebar = useRef<HTMLElement>(null),
    menuButton = useRef<HTMLButtonElement>(null);
  const { toast, act } = useUI();
  const powerJobs = usePowerNotifications(Boolean(user));
  const page = route.split(/[/?]/)[0];
  const category = route.split("?")[0].split("/")[1];
  async function loadAccount() {
    try {
      const status = await api<{ authenticated: boolean }>("/api/auth/status");
      if (status.authenticated)
        setUser((await api<{ user: User }>("/api/account")).user);
      setInitialError("");
    } catch (e) {
      setInitialError((e as Error).message);
    } finally {
      setReady(true);
    }
  }
  useEffect(() => {
    void loadAccount();
    const handler = () => {
      setRoute(hash());
      setDrawer(false);
      setNavSearch("");
    };
    const expired = () => {
      setUser(null);
      setServer(null);
      selectServer("");
      toast("Your session expired. Please sign in again.", "error");
    };
    window.addEventListener("hashchange", handler);
    window.addEventListener("session-expired", expired);
    return () => {
      window.removeEventListener("hashchange", handler);
      window.removeEventListener("session-expired", expired);
    };
  }, []);
  useEffect(() => {
    if (!user) return;
    applyPreferences(user.preferences);
    const media = matchMedia("(prefers-color-scheme: light)");
    const handler = () => applyPreferences(user.preferences);
    media.addEventListener("change", handler);
    return () => media.removeEventListener("change", handler);
  }, [user]);
  useEffect(() => {
    if (!["settings", "servers", "create-server"].includes(page)) lastPage.current = page;
    document.title = `${page === "create-server" ? "Create a server" : page === "settings" ? "Settings" : navigation.find((n) => n[0] === page)?.[1] || "Your servers"} · AtherPanel`;
  }, [page]);
  useEffect(() => {
    if (!drawer) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sidebar.current?.querySelector<HTMLButtonElement>(".drawer-close")?.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawer(false);
        menuButton.current?.focus();
      }
      if (e.key === "Tab") {
        const nodes = Array.from(
          sidebar.current?.querySelectorAll<HTMLButtonElement>(
            "button:not(:disabled)",
          ) || [],
        );
        const first = nodes[0],
          last = nodes.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    const resize = () => {
      if (innerWidth > 768) setDrawer(false);
    };
    window.addEventListener("resize", resize);
    return () => {
      document.body.style.overflow = old;
      document.removeEventListener("keydown", handler);
      window.removeEventListener("resize", resize);
    };
  }, [drawer]);
  function go(next: string) {
    if (dismissSearchHistory(() => go(next))) return;
    const event = new Event("panel:navigate", { cancelable: true });
    if (!window.dispatchEvent(event)) return;
    if (next === "servers") {
      setServer(null);
      selectServer("");
    }
    if (location.hash === `#${next}`) {
      setDrawer(false);
      setNavSearch("");
    } else location.hash = next;
  }
  async function toggleTheme() {
    const preferences = {
      ...user!.preferences,
      theme: (document.documentElement.dataset.theme === "dark"
        ? "light"
        : "dark") as Preferences["theme"],
    };
    applyPreferences(preferences);
    setUser({ ...user!, preferences });
    try {
      await mutate("/api/account", { preferences }, "PATCH");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }
  async function logout() {
    try {
      await detachPush().catch(() => {});
      await mutate("/api/auth/logout");
      setUser(null);
      setServer(null);
      selectServer("");
      go("servers");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }
  async function openServer(next: Server) {
    try {
      await mutate("/api/servers/switch", { id: next.id });
      selectServer(next.id);
      setServer(next);
      go("dashboard");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }
  if (!ready)
    return (
      <div className="startup">
        <Loading />
      </div>
    );
  if (initialError)
    return (
      <div className="startup">
        <ErrorBox error={initialError} retry={loadAccount} />
      </div>
    );
  if (page === "forgot-password" || page === "reset-password")
    return (
      <Suspense fallback={<Loading />}>
        <Recovery
          reset={page === "reset-password"}
          back={() => go("servers")}
        />
      </Suspense>
    );
  if (!user) return <Login done={loadAccount} />;
  if (!browserVisitAccepted) return <PwaWelcome continueInBrowser={() => setBrowserVisitAccepted(true)} />;
  if (page === "create-server") return <div className="server-hub">
    <header className="hub-topbar"><div className="brand"><img src="/icons/athergrid.svg" width="34" height="34" alt="" /><strong>AtherPanel</strong></div><ThemeButton preference={user.preferences.theme} onClick={() => void toggleTheme()} /></header>
    <Suspense fallback={<Loading />}><CreateServer close={() => go("servers")} created={() => {}} /></Suspense>
  </div>;
  if (page === "servers" || (!server && page !== "settings"))
    return (
      <ServerHub
        user={user}
        open={openServer}
        settings={() => go("settings")}
        theme={toggleTheme}
        logout={logout}
        go={go}
      />
    );
  const initials = user.displayName
    .split(/\s+/)
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <MetricsProvider key={server?.id || "account"}>
      <div className={`workspace ${drawer ? "drawer-open" : ""}`}>
        {drawer && (
          <button
            className="drawer-backdrop"
            aria-label="Close navigation"
            onClick={() => {
              setDrawer(false);
              menuButton.current?.focus();
            }}
          />
        )}
        <aside
          className="workspace-sidebar"
          ref={sidebar}
          aria-label="Main navigation"
        >
          <div className="sidebar-brand">
            <img className="sidebar-logo" src="/icons/athergrid.svg" alt="" />
            <span className="sidebar-brand-copy">
              <strong>AtherPanel</strong>
              <small>SERVER WORKSPACE</small>
            </span>
            <ThemeButton className="drawer-theme" preference={user.preferences.theme} onClick={() => void toggleTheme()} />
            <IconButton
              label="Close navigation"
              className="drawer-close"
              onClick={() => setDrawer(false)}
            >
              <X size={18} />
            </IconButton>
          </div>
          <nav className="sidebar-navigation">
            <button
              className="sidebar-item"
              title="Your servers"
              onClick={() => go("servers")}
            >
              <span className="sidebar-item-icon">
                <ServerIcon size={19} />
              </span>
              <span className="sidebar-item-label">Your servers</span>
            </button>
            <span className="sidebar-section-label">Manage server</span>
            {navigation.map(([id, label, Icon]) => (
              <button
                key={id}
                disabled={!server}
                className={`sidebar-item ${page === id ? "active" : ""}`}
                title={label}
                aria-label={label}
                aria-current={page === id ? "page" : undefined}
                onClick={() => go(id)}
              >
                <span className="sidebar-item-icon">
                  <Icon size={19} />
                </span>
                <span className="sidebar-item-label">{label}</span>
                <ChevronRight size={14} className="sidebar-item-chevron" />
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <button
              className={`sidebar-item ${page === "settings" ? "active" : ""}`}
              title="Account settings"
              aria-label="Account settings"
              onClick={() => go("settings")}
            >
              <span className="sidebar-item-icon">
                <SettingsIcon size={19} />
              </span>
              <span className="sidebar-item-label">Settings</span>
            </button>
            <div className="sidebar-profile">
              <button
                className="profile-avatar"
                onClick={() => go("settings/profile")}
                aria-label="Your profile"
              >
                {initials}
              </button>
              <span className="profile-copy">
                <strong>{user.displayName}</strong>
                <small>{user.role}</small>
              </span>
              <button
                className="logout-button"
                title="Sign out"
                aria-label="Sign out"
                onClick={logout}
              >
                <LogOut size={17} />
              </button>
            </div>
          </div>
        </aside>
        <div className="workspace-main">
          <header className="workspace-topbar">
            <div className="topbar-title">
              <button
                ref={menuButton}
                className="mobile-menu"
                aria-label="Open navigation"
                aria-expanded={drawer}
                onClick={() => setDrawer(true)}
              >
                <Menu size={20} />
              </button>
              <h1 className="ribbon-title">
                {page === "settings"
                  ? "Settings"
                  : navigation.find((n) => n[0] === page)?.[1] || "AtherPanel"}
              </h1>
            </div>
            <GlobalSearch go={go} server={!!server} />
            {server ? (
              <div className="ribbon-actions">
                <ServerStatus pending={powerJobs.find(j => j.serverId === server.id && ["queued", "running"].includes(j.state))} />
                <NotificationCenter go={go} />
                <ThemeButton preference={user.preferences.theme} onClick={() => void toggleTheme()} />
                <PowerControls serverId={server.id} act={act} jobs={powerJobs} />
                <IconButton
                  label="User settings"
                  className="ribbon-settings"
                  onClick={() => go("settings")}
                >
                  <SettingsIcon size={18} />
                </IconButton>
              </div>
            ) : (
              <Button onClick={() => go("servers")}>
                <ArrowLeft size={16} />
                Your servers
              </Button>
            )}
          </header>
          <main
            id="main"
            className={`workspace-content ${["settings", "server-settings"].includes(page) ? "settings-workspace" : page === "console" ? "console-workspace" : ""}`}
            key={`${server?.id || "account"}:${page}`}
          >
            <Suspense fallback={<Loading />}>
              {page === "settings" ? (
                <Settings
                  user={user}
                  update={setUser}
                  category={category}
                  go={go}
                  back={() => go(server ? lastPage.current : "servers")}
                />
              ) : page === "server-settings" ? (
                <ServerSettings
                  server={server!}
                  category={category}
                  go={go}
                  updated={setServer}
                />
              ) : page === "resources" ? (
                <Resources />
              ) : page === "worlds" ? (
                <>
                  <Tabs
                    items={[
                      ["worlds", "Worlds"],
                      ["backups", "Backups"],
                    ]}
                    value={category === "backups" ? "backups" : "worlds"}
                    onChange={(v) =>
                      go(v === "backups" ? "worlds/backups" : "worlds")
                    }
                  />
                  <Management
                    key={category || "worlds"}
                    page={category === "backups" ? "backups" : "worlds"}
                    server={server!}
                  />
                </>
              ) : page === "dashboard" ? (
                <Dashboard server={server!} go={go} />
              ) : page === "console" ? (
                <Console
                  serverId={server!.id}
                  wrap={user.preferences.consoleWrap}
                />
              ) : page === "files" ? (
                <Files key={route} />
              ) : page === "plugins" || page === "plugin-configs" ? (
                <Extensions page={page} key={route} server={server!} />
              ) : (
                <Management page={page} server={server!} key={route} />
              )}
            </Suspense>
          </main>
        </div>
      </div>
    </MetricsProvider>
  );
}
function ServerStatus({ pending }: { pending?: PowerJob }) {
  const { data, error } = useMetrics();
  const state = !data || error ? "unknown" : data.online ? "online" : "offline";
  const label = pending ? `Server ${pending.phase || "queued"}` : error ? "Server status unavailable" : !data ? "Checking server" : data.online ? "Server online" : "Server stopped";
  return <span className={`server-status-icon ribbon-status ${state}`} title={label} aria-label={label}>
    <ServerIcon size={21} /><i className={`connection-dot ${state}`} />
  </span>;
}
function PowerControls({
  serverId,
  act,
  jobs,
}: {
  serverId: string;
  act: ReturnType<typeof useUI>["act"];
  jobs: PowerJob[];
}) {
  const status = useMetrics(),
    [busy, setBusy] = useState(false),
    [mobileOpen, setMobileOpen] = useState(false),
    dropdown = useRef<HTMLDetailsElement>(null);
  const { run } = useUI();
  const pending = jobs.find(j => j.serverId === serverId && ["queued", "running"].includes(j.state));
  const pendingLabel = pending?.state === "queued" ? "Queued" : pending?.action === "start" ? "Starting" : pending?.action === "stop" ? "Stopping" : "Restarting";
  useEffect(() => {
    const completed = () => { void status.reload(); };
    window.addEventListener("panel:power-complete", completed);
    return () => window.removeEventListener("panel:power-complete", completed);
  }, [status.reload]);
  async function enqueue(action: string) {
    const r = await mutate<{ job: PowerJob; message: string }>("/api/server/power", { action });
    window.dispatchEvent(new CustomEvent("panel:power-queued", { detail: r.job }));
    return r;
  }
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!dropdown.current?.contains(e.target as Node))
        dropdown.current?.removeAttribute("open");
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") dropdown.current?.removeAttribute("open");
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, []);
  async function power(action: string) {
    setBusy(true);
    await run(async () => {
      return enqueue(action);
    }, `Server ${action} queued.`);
    setBusy(false);
  }
  function request(action: string) {
    dropdown.current?.removeAttribute("open");
    setMobileOpen(false);
    if (action === "start") void power(action);
    else
      act({
        title: action === "stop" ? "Stop server?" : "Restart server?",
        description:
          "The server will shut down gracefully in the background. Connected players will be disconnected.",
        submit: action === "stop" ? "Stop server" : "Restart server",
        danger: true,
        onSubmit: () => enqueue(action),
      });
  }
  const s = status.data,
    reasons = s?.restartReasons || [];
  return (
    <div className="power-controls" key={serverId}>
      <details className="restart-dropdown desktop-power-control" ref={dropdown}>
        <summary className="button" aria-label="Restart options">
          <RotateCw size={15} />
          <span className="power-label">Restart</span>
          {reasons.length > 0 && (
            <span className="restart-count">{reasons.length}</span>
          )}
          <ChevronRight className="dropdown-chevron" size={13} />
        </summary>
        <div className="restart-popover">
          <strong>
            {reasons.length ? "Restart required" : "Server restart"}
          </strong>
          {reasons.length ? (
            <ul>
              {reasons.map((r) => (
                <li key={r.label}>{r.label}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">No pending configuration changes.</p>
          )}
          <Button
            kind="primary"
            disabled={busy || !!pending || !s || !!status.error || !s.online}
            onClick={() => request("restart")}
          >
            <RotateCw size={15} />
            Restart server
          </Button>
          {!s?.online && (
            <small className="muted">
              Start the server to apply pending changes.
            </small>
          )}
        </div>
      </details>
      <Button
        className="desktop-power-control"
        kind={s?.online ? "stop" : "primary"}
        onClick={() => request(s?.online ? "stop" : "start")}
        disabled={busy || !!pending || !s || !!status.error}
        busy={busy || !!pending}
        title={pending ? pending.phase === "waiting" ? "Waiting for the current server change to finish" : `${pendingLabel} the server` : undefined}
      >
        {s?.online ? <Square size={14} /> : <Play size={14} />}
        <span>{pending ? pendingLabel : s?.online ? "Stop" : "Start"}</span>
      </Button>
      <IconButton
        label="Server power controls"
        className="mobile-power-trigger"
        aria-haspopup="dialog"
        aria-expanded={mobileOpen}
        onClick={() => setMobileOpen(true)}
      >
        <Power size={18} />
      </IconButton>
      {mobileOpen && (
        <Modal title="Server power" close={() => setMobileOpen(false)} className="mobile-power-dialog">
          <div className="modal-body mobile-power-body">
            <p className="muted">
              {pending ? `${pendingLabel} the server…` : !s ? "Checking server status…" : s.online ? "Server online" : "Server stopped"}
            </p>
            <Button
              kind={s?.online ? "stop" : "primary"}
              disabled={busy || !!pending || !s || !!status.error}
              busy={busy || !!pending}
              onClick={() => request(s?.online ? "stop" : "start")}
            >
              {s?.online ? <Square size={16} /> : <Play size={16} />}
              {pending ? pendingLabel : s?.online ? "Stop server" : "Start server"}
            </Button>
            <div className="mobile-restart-reasons">
              <strong>{reasons.length ? "Restart required" : "Server restart"}</strong>
              {reasons.length ? (
                <ul>{reasons.map((r) => <li key={r.label}>{r.label}</li>)}</ul>
              ) : (
                <p className="muted">No pending configuration changes.</p>
              )}
            </div>
            <Button
              disabled={busy || !!pending || !s || !!status.error || !s.online}
              onClick={() => request("restart")}
            >
              <RotateCw size={16} />
              Restart server
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Login({ done }: { done: () => Promise<void> }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [visible, setVisible] = useState(false);
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      await mutate("/api/auth/login", {
        username: form.get("username"),
        password: form.get("password"),
        rememberMe: form.get("remember") === "on",
      });
      await done();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <section className="login-card">
        <img src="/icons/athergrid.svg" width="52" height="52" alt="" />
        <span className="eyebrow">ATHERGRID</span>
        <h1>Welcome back.</h1>
        <p className="muted">Your server. Your world. Your workspace.</p>
        <form onSubmit={login}>
          <Field label="Username">
            <input name="username" autoComplete="username" required autoFocus />
          </Field>
          <Field label="Password">
            <span className="password-input">
              <input
                name="password"
                type={visible ? "text" : "password"}
                autoComplete="current-password"
                required
              />
              <IconButton
                label={visible ? "Hide password" : "Show password"}
                onClick={() => setVisible((v) => !v)}
              >
                {visible ? <EyeOff size={17} /> : <Eye size={17} />}
              </IconButton>
            </span>
          </Field>
          <label className="checkbox-row">
            <input type="checkbox" name="remember" defaultChecked />
            Remember me
          </label>
          <ErrorBox error={error} />
          <Button type="submit" kind="primary" busy={busy}>
            Sign in
            <ChevronRight size={16} />
          </Button>
        </form>
        <Button
          kind="quiet"
          onClick={() => {
            location.hash = "forgot-password";
          }}
        >
          Forgot password?
        </Button>
      </section>
      <small className="login-foot">
        AtherPanel · Minecraft server management
      </small>
    </main>
  );
}
function ServerHub({
  user,
  open,
  settings,
  logout,
  theme,
  go,
}: {
  user: User;
  open: (s: Server) => void;
  settings: () => void;
  logout: () => void;
  theme: () => void;
  go: (route: string) => void;
}) {
  const resource = useResource<{ servers: Server[] }>("/api/servers"),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all");
  const { act } = useUI();
  function create() {
    go("create-server");
  }
  const allServers = resource.data?.servers || [];
  const servers = allServers.filter((s) =>
    `${s.name} ${s.domain} ${s.software}`.toLowerCase().includes(search.toLowerCase()) &&
    (filter === "all" || (filter === "online" ? s.isOnline : !s.isOnline)),
  );
  return (
    <div className="server-hub">
      <header className="hub-topbar">
        <div className="brand">
          <img src="/icons/athergrid.svg" width="34" height="34" alt="" />
          <strong>AtherPanel</strong>
        </div>
        <div className="actions">
          <NotificationCenter go={go} />
          <ThemeButton preference={user.preferences.theme} onClick={theme} />
          <Button onClick={settings}>
            <SettingsIcon size={16} />
            <span className="hub-user">{user.displayName}</span>
          </Button>
          <IconButton label="Sign out" onClick={logout}>
            <LogOut size={16} />
          </IconButton>
        </div>
      </header>
      <main className="hub-content">
        <div className="hub-welcome">
          <span>Welcome back, {user.displayName.split(" ")[0]}</span>
          <span className="hub-live-summary"><i className="connection-dot online" />{allServers.filter(s => s.isOnline).length} online <span>·</span> {allServers.reduce((n, s) => n + s.playerCount, 0)} players connected</span>
        </div>
        <Header
          title="Your servers"
          showTitle
          description="Pick a server and make yourself at home."
        >
          <Button kind="primary" onClick={create}>
            + New server
          </Button>
        </Header>
        <div className="toolbar hub-toolbar">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search servers…"
          />
          <Tabs items={[["all", `All servers (${allServers.length})`], ["online", "Online"], ["offline", "Stopped"]]} value={filter} onChange={setFilter} />
          <Refresh onClick={resource.reload} />
        </div>
        <ErrorBox error={resource.error} retry={resource.reload} />
        {resource.loading ? (
          <Loading />
        ) : (
          <div className="server-grid hub-server-list">
            {servers.map((s) => (
              <Card className="server-card" key={s.id}>
                <div className="server-card-heading">
                  <span className="large-icon server-status-icon">
                    <ServerAvatar src={`/api/v2/icon?serverId=${encodeURIComponent(s.id)}`} size={54} />
                    <i
                      className={`connection-dot ${s.isOnline ? "online" : "offline"}`}
                    />
                  </span>
                  <div>
                    <h2>{s.name}</h2>
                    <p>
                      <SoftwareIcon software={s.software} size={16} />
                      {s.software} {s.version}
                    </p>
                  </div>
                </div>
                <div className="server-address"><small>Server address</small><CopyButton
                  value={s.domain || `play.athergrid.dev:${s.port}`}
                /></div>
                <div className="server-card-stats">
                  <div><small><Users size={13} />Players</small><strong>{s.playerCount}<span> / {s.maxPlayers}</span></strong></div>
                  <div><small><Cpu size={13} />Memory</small><strong>{s.memory ? ram(s.memory.used) : s.isOnline ? "—" : "0 MB"}</strong></div>
                </div>
                <div className="server-card-footer">
                  <span className={`server-state ${s.isOnline ? "online" : "offline"}`}><i className={`connection-dot ${s.isOnline ? "online" : "offline"}`} />{s.isOnline ? "Online" : "Stopped"}</span>
                  <Button kind="primary" onClick={() => open(s)}>
                    Open server
                    <ChevronRight size={16} />
                  </Button>
                  {!s.isDefault && (
                    <IconButton
                      label={`Delete ${s.name}`}
                      onClick={() =>
                        act({
                          title: `Delete ${s.name}?`,
                          description:
                            "This stops and removes the server and all its files. Download a backup first. Type the server name to confirm.",
                          fields: [{ name: "confirm", label: "Server name" }],
                          danger: true,
                          submit: "Delete server",
                          onSubmit: (v) => {
                            if (v.confirm !== s.name)
                              throw new Error(
                                "The server name does not match.",
                              );
                            return mutate(
                              `/api/servers/${encodeURIComponent(s.id)}`,
                              undefined,
                              "DELETE",
                            );
                          },
                          after: resource.reload,
                        })
                      }
                    >
                      <X size={16} />
                    </IconButton>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
        {!resource.loading && !resource.error && !servers.length && (
          <Empty
            title="No matching servers"
            detail="Try another name, or create your first server."
          />
        )}
        <footer className="hub-footer">
          <ServerIcon size={14} />
          {allServers.length} server{allServers.length === 1 ? "" : "s"} in your workspace<span>Athergrid · Minecraft, made manageable.</span>
        </footer>
      </main>
    </div>
  );
}
