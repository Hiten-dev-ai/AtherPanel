import type { PowerJob } from "./Notifications";
export type ServerState = "online" | "offline" | "unknown" | "queued" | "starting" | "stopping" | "restarting";
export function serverState(online: boolean | undefined, pending?: PowerJob, unavailable = false): { state: ServerState; label: string; transitioning: boolean } {
  if (pending && ["queued", "running"].includes(pending.state)) {
    const action = pending.action === "restart" ? "Restart" : pending.action === "stop" ? "Stop" : "Start";
    if (pending.state === "queued" || pending.phase === "waiting") return { state: "queued", label: `${action} queued`, transitioning: true };
    return { state: pending.action === "restart" ? "restarting" : pending.action === "stop" ? "stopping" : "starting", label: action === "Restart" ? "Restarting" : action === "Stop" ? "Stopping" : "Starting", transitioning: true };
  }
  if (unavailable || online === undefined) return { state: "unknown", label: unavailable ? "Status unavailable" : "Checking server", transitioning: false };
  return { state: online ? "online" : "offline", label: online ? "Online" : "Stopped", transitioning: false };
}
