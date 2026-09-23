import { useEffect, useRef, useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { useResource } from "./api";
import { dismissSearchHistory, openSearchHistory } from "./searchHistory";
const pages = [
  ["Dashboard", "dashboard", "TPS CPU memory world size"],
  ["Console", "console", "commands live output"],
  ["Logs", "logs", "archives"],

  ["Players", "players", "whitelist operators bans"],
  ["Plugins / Mods", "plugins", "extensions marketplace"],
  ["Worlds", "worlds", "dimensions"],
  ["Backups", "worlds/backups", "restore download"],
  ["Resources", "resources", "task manager CPU RAM disk network TPS"],
  ["Server identity", "server-settings/identity", "name icon MOTD"],
  [
    "Server properties",
    "server-settings/properties",
    "difficulty gamemode pvp seed players port",
  ],
  ["Plugin settings", "server-settings/plugin-configs", "configuration"],
  ["Server software", "server-settings/software", "updates changelog version"],
  ["Hardware", "server-settings/hardware", "memory allocation CPU cores RAM"],
  ["Network & ports", "server-settings/ports", "firewall"],
  ["AI diagnosis", "settings/ai", "Gemini crash issue reports"],
  ["Profile", "settings/profile", "email account username"],
  ["Security", "settings/security", "password"],
  ["Email delivery", "settings/email", "SMTP password reset"],
  ["Appearance", "settings/appearance", "theme light dark accent"],
  ["Preferences", "settings/preferences", "console accessibility"],
  ["Notifications", "settings/notifications", "alerts"],
  ["Users", "settings/users", "panel access"],
];
export default function GlobalSearch({
  go,
  server,
}: {
  go: (route: string) => void;
  server: boolean;
}) {
  const [query, setQuery] = useState(""),
    [search, setSearch] = useState(""),
    [open, setOpen] = useState(false),
    [index, setIndex] = useState(0);
  const root = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 300);
    setIndex(0);
    return () => clearTimeout(t);
  }, [query]);
  const remote = useResource<{
    results: { title: string; detail?: string; type: string; route: string }[];
  }>(
    server && search.length > 1
      ? `/api/v2/search?q=${encodeURIComponent(search)}`
      : null,
  );
  const matches = pages
    .filter((p) =>
      `${p[0]} ${p[2]}`.toLowerCase().includes(query.toLowerCase()),
    )
    .map((p) => ({ title: p[0], detail: "Page", route: p[1], type: "page" }));
  const results = [
    ...matches,
    ...(query.trim() === search ? remote.data?.results || [] : []),
  ].slice(0, 55);
  function choose(route: string) {
    go(route);
    setQuery("");
    close();
  }
  function close() {
    setOpen(false);
    input.current?.blur();
  }
  function show() {
    if (matchMedia("(max-width: 768px)").matches && !openSearchHistory(close))
      return;
    setOpen(true);
  }
  function dismiss() {
    if (!dismissSearchHistory()) close();
  }
  useEffect(() => {
    const click = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) dismiss();
    };
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        input.current?.focus();
      }
      if (e.key === "Escape") dismiss();
    };
    document.addEventListener("pointerdown", click);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", click);
      document.removeEventListener("keydown", key);
      dismissSearchHistory();
    };
  }, []);
  return (
    <div
      className={`workspace-search global-search ${open ? "search-open" : ""}`}
      ref={root}
    >
      <label className="search-input">
        <Search size={17} />
        <input
          ref={input}
          value={query}
          placeholder="Search everything…"
          aria-label="Search everything except log contents"
          role="combobox"
          aria-expanded={open && !!query}
          aria-controls="global-results"
          aria-activedescendant={
            open && results[index] ? `search-result-${index}` : undefined
          }
          onFocus={show}
          onChange={(e) => {
            setQuery(e.target.value);
            show();
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, results.length - 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => Math.max(0, i - 1));
            }
            if (e.key === "Enter" && results[index]) {
              e.preventDefault();
              choose(results[index].route);
            }
          }}
        />
      </label>
      {open && query && (
        <div className="search-results" role="listbox" id="global-results">
          {results.map((r, i) => (
            <button
              id={`search-result-${i}`}
              key={`${r.route}-${i}`}
              role="option"
              aria-selected={i === index}
              onMouseEnter={() => setIndex(i)}
              onClick={() => choose(r.route)}
            >
              <Search size={15} />
              <span>
                <strong>{r.title}</strong>
                <small>{r.detail || r.type}</small>
              </span>
              <ChevronRight size={14} />
            </button>
          ))}
          {remote.loading && search.length > 1 && (
            <span>Searching server…</span>
          )}
          {remote.error && <span>{remote.error}</span>}
          {!results.length && !remote.loading && (
            <span>No matches. Log contents are excluded.</span>
          )}
        </div>
      )}
    </div>
  );
}
