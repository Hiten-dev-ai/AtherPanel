import { useMetrics, type Metrics } from "../metrics";
import { bytes, ram } from "../api";
import { Card, ErrorBox, Loading } from "../ui";
function Chart({
  title,
  value,
  detail,
  history,
  read,
  max,
  second,
}: {
  title: string;
  value: string;
  detail: string;
  history: Metrics[];
  read: (m: Metrics) => number | null;
  max?: number;
  second?: (m: Metrics) => number;
}) {
  const cap =
    max ||
    Math.max(
      1,
      ...history.map((h) => Math.max(read(h) || 0, second?.(h) || 0)),
    ) * 1.15;
  const points = (fn: (m: Metrics) => number | null) =>
    history
      .map(
        (m, i) =>
          `${(i / Math.max(1, history.length - 1)) * 600},${140 - (Math.min(cap, Math.max(0, fn(m) || 0)) / cap) * 128}`,
      )
      .join(" ");
  return (
    <Card className="resource-card">
      <div className="resource-heading">
        <h2>{title}</h2>
        <strong>{value}</strong>
      </div>
      <p className="muted">{detail}</p>
      <svg
        viewBox="0 0 600 150"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${title}: ${value}. Last ${history.length * 5} seconds.`}
      >
        <path
          d="M0 12H600 M0 44H600 M0 76H600 M0 108H600 M0 140H600"
          className="chart-grid"
        />
        {history.length > 1 && (
          <>
            <polygon
              points={`0,140 ${points(read)} 600,140`}
              className="chart-fill"
            />
            <polyline points={points(read)} className="chart-line" />
            {second && (
              <polyline
                points={points(second)}
                className="chart-line secondary"
              />
            )}
          </>
        )}
      </svg>
      <div className="chart-caption">
        <span>{Math.max(0, (history.length - 1) * 5)} seconds ago</span>
        <span>Now · updates every 5 seconds</span>
      </div>
    </Card>
  );
}
export default function Resources() {
  const r = useMetrics(),
    s = r.data;
  return (
    <>
      <ErrorBox error={r.error} retry={r.reload} />
      {!s ? (
        <Loading />
      ) : (
        <div className="resources-grid">
          <Chart
            title="CPU"
            value={`${s.cpuPercent.toFixed(1)}%`}
            detail={`Minecraft server · ${s.cpuThreads} allocated threads`}
            history={r.history}
            read={(m) => m.cpuPercent}
            max={100}
          />
          <Chart
            title="Memory"
            value={ram(Math.round(s.memoryUsedMb))}
            detail={`Minecraft server · ${ram(s.memoryMaxMb)} allocated`}
            history={r.history}
            read={(m) => m.memoryUsedMb}
            max={Math.max(s.memoryMaxMb, s.memoryUsedMb)}
          />
          <Chart
            title="Disk"
            value={`${bytes(s.diskReadBps + s.diskWriteBps)}/s`}
            detail={`Minecraft I/O · green read / blue write · VPS storage ${bytes(s.diskUsedBytes)} / ${bytes(s.diskTotalBytes)}`}
            history={r.history}
            read={(m) => m.diskReadBps}
            second={(m) => m.diskWriteBps}
          />
          <Chart
            title="Network"
            value={`${bytes(s.networkRxBps + s.networkTxBps)}/s`}
            detail="VPS traffic · green download / blue upload"
            history={r.history}
            read={(m) => m.networkRxBps}
            second={(m) => m.networkTxBps}
          />
          <Chart
            title="TPS"
            value={s.online && s.tps !== null ? s.tps.toFixed(1) : "—"}
            detail={
              s.online
                ? "Minecraft tick rate · target 20 TPS"
                : "Server stopped"
            }
            history={r.history}
            read={(m) => m.tps}
            max={20}
          />
        </div>
      )}
    </>
  );
}
