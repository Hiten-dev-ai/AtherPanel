import Issues from "./Issues";
import { Activity, Cpu, Globe, MemoryStick } from "lucide-react";
import { ram, useResource } from "../api";
import type { Server, World } from "../types";
import { Badge, Card, CopyButton, ErrorBox, Loading } from "../ui";
import { useMetrics } from "../metrics";
export default function Dashboard({
  server,
  go,
}: {
  server: Server;
  go: (s: string) => void;
}) {
  const metrics = useMetrics(),
    worlds = useResource<{ worlds: World[] }>("/api/worlds");
  const s = metrics.data,
    world = worlds.data?.worlds.find((w) => w.isActive);
  const cards = s
    ? [
        {
          label: "TPS",
          value: s.online && s.tps !== null ? s.tps.toFixed(1) : "—",
          detail: s.online
            ? s.tps === null
              ? "Not reported by this software"
              : "20 ticks per second target"
            : `Server ${metrics.connection.label.toLowerCase()}`,
          Icon: Activity,
        },
        {
          label: "CPU",
          value: s.cpuPercent.toFixed(1) + "%",
          detail: s.cpuThreads + " allocated CPU threads",
          Icon: Cpu,
        },
        {
          label: "Memory",
          value: ram(Math.round(s.memoryUsedMb)),
          detail: "Minecraft server · " + ram(s.memoryMaxMb) + " allocated",
          Icon: MemoryStick,
        },
        {
          label: "World size",
          value: world ? ram(Number(world.sizeMb)) : "—",
          detail: world?.name || "Active world",
          Icon: Globe,
        },
      ]
    : [];
  return (
    <>
      <ErrorBox error={metrics.error} retry={metrics.reload} />
      <Card className="server-overview">
        <div>
          <h1>{server.name}</h1>
          <div className="inline-meta">
            <Badge>
              {server.software} {server.version}
            </Badge>
            <span className={`server-state ${metrics.connection.state}`}><i className={`connection-dot ${metrics.connection.state}`} />{metrics.connection.label}</span>
          </div>
        </div>
        <CopyButton value={server.domain || "play.athergrid.dev"} />
      </Card>
      {!s ? (
        <Loading />
      ) : (
        <div className="metrics-grid dashboard-metrics">
          {cards.map(({ label, value, detail, Icon }) => (
            <Card className="metric-card" key={label}>
              <div className="metric-label">
                <span>{label}</span>
                <Icon size={18} />
              </div>
              <strong>{value}</strong>
              <small>{detail}</small>
            </Card>
          ))}
        </div>
      )}
      <ErrorBox error={worlds.error} retry={worlds.reload} />
      <Issues go={go} />
    </>
  );
}
