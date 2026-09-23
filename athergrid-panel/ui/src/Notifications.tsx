import { useEffect, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { api, mutate } from "./api";
import { Button, IconButton, useUI } from "./ui";

const supported = () => "Notification" in window && "PushManager" in window && "serviceWorker" in navigator;
async function registration() {
  return Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("The app is still preparing notifications. Please try again.")), 10000))]);
}
export async function detachPush() {
  if (!supported()) return;
  const worker = await navigator.serviceWorker.getRegistration();
  const subscription = await worker?.pushManager.getSubscription();
  if (subscription) await mutate("/api/push/unsubscribe", { endpoint: subscription.endpoint });
}
export function Notifications() {
  const [enabled, setEnabled] = useState(false), [busy, setBusy] = useState(false);
  const { toast } = useUI();
  useEffect(() => {
    let active = true;
    if (supported()) void registration().then(async worker => {
      const sub = await worker.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        await mutate("/api/push/subscribe", sub.toJSON());
        if (active) setEnabled(true);
      }
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  async function toggle() {
    if (!supported()) { toast("Install AtherPanel, then enable notifications in the app.", "error"); return; }
    setBusy(true);
    try {
      if (enabled) {
        await detachPush();
        const sub = await (await registration()).pushManager.getSubscription();
        await sub?.unsubscribe(); setEnabled(false); toast("Alerts disabled on this device."); return;
      }
      // Keep the permission request directly in the user gesture for Safari/iOS.
      if (await Notification.requestPermission() !== "granted") throw new Error("Allow notifications in your browser or app settings to receive server alerts.");
      const worker = await registration(), { publicKey } = await api<{ publicKey: string }>("/api/push/key");
      const key = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
      const sub = await worker.pushManager.getSubscription() || await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      await mutate("/api/push/subscribe", sub.toJSON());
      setEnabled(true); toast("Server alerts enabled.");
    } catch (error) { toast((error as Error).message, "error"); }
    finally { setBusy(false); }
  }
  const icon = enabled ? <BellRing size={18} /> : <Bell size={18} />;
  return <div className="notification-settings">
    <p className="muted">System notifications for crashes, server actions, backups, and software updates. On iPhone or iPad, install and open the app first.</p>
    <Button kind="primary" busy={busy} onClick={() => void toggle()}>{icon}{enabled ? "Disable on this device" : "Enable server alerts"}</Button>
  </div>;
}

export type PowerJob = { id: string; serverId: string; serverName: string; action: string; state: string; phase?: string; error?: string; requestedAt: string };
export function usePowerNotifications(loggedIn: boolean) {
  const { toast } = useUI();
  const [jobs, setJobs] = useState<PowerJob[]>([]);
  useEffect(() => {
    if (!loggedIn) return;
    const started = Date.now(), seen = new Set<string>();
    let active = true, polling = false, generation = 0;
    if (supported()) void registration().then(async worker => {
      const sub = await worker.pushManager.getSubscription();
      if (active && sub && Notification.permission === "granted") await mutate("/api/push/subscribe", sub.toJSON());
    }).catch(() => {});
    async function poll() {
      if (polling || document.hidden) return;
      polling = true;
      const currentGeneration = generation;
      try {
        const { jobs } = await api<{ jobs: PowerJob[] }>("/api/v2/power/jobs");
        if (!active) return;
        if (currentGeneration === generation) setJobs(jobs);
        for (const job of jobs) {
          if (!["complete", "failed"].includes(job.state) || seen.has(job.id)) continue;
          seen.add(job.id);
          if (Date.parse(job.requestedAt) < started) continue;
          toast(job.state === "failed" ? `${job.serverName}: ${job.error}` : `${job.serverName}: ${job.action === "start" ? "started" : job.action === "stop" ? "stopped" : "restarted"}.`, job.state === "failed" ? "error" : "success");
          window.dispatchEvent(new Event("panel:power-complete"));
        }
      } catch {} finally { polling = false; }
    }
    void poll(); const timer = setInterval(() => void poll(), 2000);
    const queued = (event: Event) => {
      const job = (event as CustomEvent<PowerJob>).detail;
      generation++;
      if (job) setJobs(items => [...items.filter(item => item.id !== job.id), job]);
      void poll();
    };
    window.addEventListener("panel:power-queued", queued);
    document.addEventListener("visibilitychange", poll);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", poll); window.removeEventListener("panel:power-queued", queued); };
  }, [loggedIn]);
  return jobs;
}
