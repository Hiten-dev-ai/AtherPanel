import { Select } from "../Select";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ChevronRight, Terminal, X } from "lucide-react";
import { api, apiUrl } from "../api";
import { Button, ErrorBox, IconButton, SearchInput, useUI } from "../ui";
import { useMetrics } from "../metrics";
type ConsoleLine = { text: string; kind: "log" | "command" | "response" | "notice" | "error" };
const logLines = (lines: string[]): ConsoleLine[] => lines.map(text => ({ text, kind: "log" }));
const presets = [
  ["help", "List available commands"],
  ["list", "Show connected players"],
  ["tps", "Show server tick rate"],
  ["version", "Show server software"],
  ["save-all", "Save all worlds"],
  ["whitelist list", "Show whitelisted players"],
  ["plugins", "List loaded plugins"],
  ["time query daytime", "Show world time"],
  ["weather clear", "Clear the weather"],
  ["say ", "Broadcast a message"],
];
export default function Console({
  serverId,
  wrap,
}: {
  serverId: string;
  wrap: boolean;
}) {
  const status = useMetrics(),
    online = !!status.data?.online && !status.connection.transitioning;
  const [lines, setLines] = useState<ConsoleLine[]>([]),
    [query, setQuery] = useState(""),
    [level, setLevel] = useState("all"),
    [auto, setAuto] = useState(true),
    [command, setCommand] = useState(""),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [picker, setPicker] = useState(false);
  const viewport = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    history = useRef<string[]>([]),
    position = useRef(-1),
    lastLog = useRef<string[]>([]);
  const { toast } = useUI();
  useEffect(() => {
    if (!online) {
      setError("");
      setPicker(false);
      return;
    }
    let active = true,
      lastEvent = Date.now(),
      polling = false;
    lastLog.current = [];
    function merge(next: string[], initial = false) {
      if (!active) return;
      const old = lastLog.current;
      let overlap = Math.min(old.length, next.length);
      while (
        overlap &&
        old.slice(-overlap).join("\n") !== next.slice(0, overlap).join("\n")
      )
        overlap--;
      lastLog.current = next;
      setLines((prev) =>
        (initial && old.length === 0
          ? [...logLines(next), ...prev.filter(line => line.kind !== "log")]
          : [...prev, ...logLines(next.slice(overlap))]
        ).slice(-1500),
      );
    }
    const source = new EventSource(apiUrl("/api/v2/console/stream"));
    source.onmessage = (e) => {
      lastEvent = Date.now();
      setError("");
      try {
        const data = JSON.parse(e.data);
        if (data.type === "stopped") {
          source.close();
          void status.reload();
          return;
        }
        if (data.lines) {
          if (data.type === "initial") merge(data.lines, true);
          else {
            lastLog.current = [...lastLog.current, ...data.lines].slice(-500);
            setLines((prev) => [...prev, ...logLines(data.lines)].slice(-1500));
          }
        }
      } catch {}
    };
    source.onerror = () => {
      if (active)
        setError(
          "Live connection interrupted. Reading the latest output while it reconnects.",
        );
    };
    const poll = async () => {
      if (
        !active ||
        polling ||
        document.hidden ||
        Date.now() - lastEvent < 4500
      )
        return;
      polling = true;
      try {
        const r = await api<{ online: boolean; lines: string[] }>(
          "/api/v2/console/tail",
        );
        if (!r.online) {
          source.close();
          void status.reload();
        } else {
          merge(r.lines, true);
          setError("");
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        polling = false;
      }
    };
    const timer = setInterval(poll, 5000);
    return () => {
      active = false;
      clearInterval(timer);
      source.close();
    };
  }, [serverId, online]);
  useEffect(() => {
    if (auto && viewport.current)
      viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [lines, auto, query, level]);
  useEffect(() => {
    const node = viewport.current;
    if (!auto || !node) return;
    const observer = new ResizeObserver(() => { node.scrollTop = node.scrollHeight; });
    observer.observe(node);
    return () => observer.disconnect();
  }, [auto]);
  async function send(e: FormEvent) {
    e.preventDefault();
    const text = command.trim().replace(/^\//, "");
    if (!text || pending || !online) return;
    if (text.length > 1000 || /[\r\n\0]/.test(text)) {
      toast("Enter a single command of at most 1000 characters.", "error");
      return;
    }
    setPending(true);
    setAuto(true);
    setCommand("");
    setLines(prev => [...prev, { text: "> " + text, kind: "command" as const }].slice(-1500));
    try {
      // Console reads should not invalidate every unrelated resource cache.
      const r = await api<{ response: string; notice?: string }>("/api/v2/console/command", {
        method: "POST", body: JSON.stringify({ command: text }),
      });
      history.current = [
        text,
        ...history.current.filter((c) => c !== text),
      ].slice(0, 50);
      position.current = -1;
      setLines((prev) =>
        [
          ...prev,
          ...(r.response?.trim()
            ? r.response.split(/\r?\n/).map(value => ({ text: value, kind: "response" as const }))
            : [{ text: r.notice || "Command sent. The server returned no text; further output may appear in the live log.", kind: "notice" as const }]),
        ].slice(-1500),
      );
      setAuto(true);
    } catch (e) {
      setCommand(text);
      setLines(prev => [...prev, { text: (e as Error).message, kind: "error" as const }].slice(-1500));
      toast((e as Error).message, "error");
    } finally {
      setPending(false);
      requestAnimationFrame(() => input.current?.focus());
    }
  }
  const visibleLines = lines.filter(
    (line) =>
      !(
        line.kind === "log" && /RCON (?:Listener|Client)|Thread RCON Client/.test(line.text) &&
        /started|shutting down/.test(line.text)
      ),
  );
  const filtered = visibleLines.filter(
    (l) =>
      l.text.toLowerCase().includes(query.toLowerCase()) &&
      (l.kind !== "log" || level === "all" || l.text.toLowerCase().includes(level)),
  );
  return (
    <div className="console-page">
      <ErrorBox error={error} />
      <section className="console-panel">
        <div className="console-toolbar">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Filter console…"
          />
          <Select
            aria-label="Log level"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          >
            <option value="all">All levels</option>
            <option value="info">Info</option>
            <option value="warn">Warnings</option>
            <option value="error">Errors</option>
          </Select>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => setAuto(e.target.checked)}
            />
            Auto-scroll
          </label>
        </div>
        <div
          className={"console-output " + (wrap ? "wrap" : "")}
          ref={viewport}
          aria-label="Server console output"
          tabIndex={0}
          onScroll={(e) => {
            const n = e.currentTarget;
            if (n.scrollHeight - n.clientHeight - n.scrollTop > 60)
              setAuto(false);
          }}
        >
          {filtered.length ? (
            filtered.map((line, i) => (
              <div
                key={i}
                className={
                  line.kind === "error" || /ERROR|SEVERE/.test(line.text)
                    ? "log-error"
                    : /WARN/.test(line.text)
                      ? "log-warn"
                      : line.kind === "command"
                        ? "log-command"
                        : line.kind === "notice" ? "muted" : ""
                }
              >
                {line.text
                  .replace(/\u001b\[[0-9;]*m/g, "")
                  .replace(/§[0-9a-fklmnor]/gi, "")}
              </div>
            ))
          ) : (
            <span className="muted">
              {!online
                ? status.connection.transitioning ? `${status.connection.label} · console will reconnect when ready.` : "Server stopped. Start it to connect the console."
                : lines.length
                  ? "No matching lines."
                  : "Connecting to the server console…"}
            </span>
          )}
        </div>
        {!auto && (
          <button className="jump-button" onClick={() => setAuto(true)}>
            <ArrowDown size={14} />
            Jump to latest
          </button>
        )}
        {(!online || pending) && lines.length > 0 && (
          <div className="console-offline" role="status">{pending ? "Sending command…" : `${status.connection.label} · console paused`}</div>
        )}
        <form className="command-form" onSubmit={send}>
          <div className="preset-anchor">
            <IconButton
              label="Predefined commands"
              disabled={!online}
              aria-expanded={picker}
              onClick={() => setPicker((v) => !v)}
            >
              <Terminal size={19} />
            </IconButton>
            {picker && (
              <div
                className="command-presets"
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setPicker(false);
                    input.current?.focus();
                  }
                }}
              >
                <div className="preset-heading">
                  <strong>Predefined commands</strong>
                  <IconButton
                    label="Close commands"
                    onClick={() => setPicker(false)}
                  >
                    <X size={15} />
                  </IconButton>
                </div>
                {presets.map(([value, description]) => (
                  <button
                    type="button"
                    key={value}
                    onClick={() => {
                      setCommand(value);
                      setPicker(false);
                      input.current?.focus();
                    }}
                  >
                    <code>{value}</code>
                    <small>{description}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          <input
            ref={input}
            aria-label="Server command"
            disabled={!online || pending}
            placeholder={
              online ? "Type a command…" : status.connection.transitioning ? `${status.connection.label}…` : "Start the server to send commands"
            }
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp") {
                e.preventDefault();
                position.current = Math.min(
                  history.current.length - 1,
                  position.current + 1,
                );
                setCommand(history.current[position.current] || "");
              }
              if (e.key === "ArrowDown") {
                e.preventDefault();
                position.current = Math.max(-1, position.current - 1);
                setCommand(history.current[position.current] || "");
              }
            }}
          />
          <Button
            type="submit"
            kind="primary"
            aria-label="Send command"
            busy={pending}
            disabled={!online || !command.trim()}
          >
            <ChevronRight size={19} />
          </Button>
        </form>
      </section>
    </div>
  );
}
