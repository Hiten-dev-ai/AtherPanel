import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useResource } from "./api";
import type { PowerJob } from "./Notifications";
import { serverState } from "./serverState";
export type Metrics = {
  time: number;
  online: boolean;
  pid: number;
  cpuPercent: number;
  cpuThreads: number;
  memoryUsedMb: number;
  memoryMaxMb: number;
  tps: number | null;
  diskUsedBytes: number;
  diskTotalBytes: number;
  diskReadBps: number;
  diskWriteBps: number;
  networkRxBps: number;
  networkTxBps: number;
  restartReasons: { label: string; at: string }[];
};
type State = ReturnType<typeof useResource<Metrics>> & { history: Metrics[]; connection: ReturnType<typeof serverState> };
const Context = createContext<State>(null!);
export function MetricsProvider({ children, pending }: { children: ReactNode; pending?: PowerJob }) {
  const resource = useResource<Metrics>("/api/v2/metrics", 5000);
  const [history, setHistory] = useState<Metrics[]>([]);
  useEffect(() => {
    if (resource.data)
      setHistory((old) => [...old, resource.data!].slice(-120));
  }, [resource.data]);
  return (
    <Context.Provider value={{ ...resource, history, connection: serverState(resource.data?.online, pending, !!resource.error) }}>
      {children}
    </Context.Provider>
  );
}
export const useMetrics = () => useContext(Context);
