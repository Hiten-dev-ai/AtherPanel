import { useState } from "react";
import { AlertTriangle, ArrowUpRight, Bell, Check, CheckCheck, Clock3, LoaderCircle, Settings, Trash2, XCircle } from "lucide-react";
import { mutate, useResource } from "./api";
import { Button, Empty, ErrorBox, IconButton, Loading, Modal, Tabs, useUI } from "./ui";

type Notice = { id: string; title: string; body: string; url: string; at: string; priority: boolean; read: boolean };
type Task = { id: string; kind: string; title: string; state: "queued" | "running" | "complete" | "failed"; phase: string; progress: number | null; detail: string; createdAt: string; updatedAt: string };
export default function NotificationCenter({ go }: { go: (route: string) => void }) {
  const [open, setOpen] = useState(false), [filter, setFilter] = useState("all"), [busy, setBusy] = useState(false);
  const resource = useResource<{ items: Notice[] }>("/api/v2/notifications", open ? 5000 : 15000);
  const taskResource = useResource<{ items: Task[] }>("/api/v2/tasks", open ? 2500 : 15000);
  const { toast } = useUI();
  const items = resource.data?.items || [], unread = items.filter(n => !n.read).length;
  const tasks = taskResource.data?.items || [], running = tasks.filter(task => task.state === "queued" || task.state === "running").length;
  const filtered = items.filter(n => filter === "unread" ? !n.read : filter === "priority" ? n.priority : true);
  async function update(action: "read" | "dismiss", id?: string) {
    setBusy(true);
    try { await mutate("/api/v2/notifications", { action, ...(id ? { id } : {}) }); await resource.reload(); return true; }
    catch (error) { toast((error as Error).message, "error"); return false; }
    finally { setBusy(false); }
  }
  function navigate(url: string) {
    const target = new URL(url, location.origin);
    if (target.origin !== location.origin) return;
    setOpen(false); go(target.hash.slice(1) || "dashboard");
  }
  return <>
    <IconButton label={unread || running ? `Notifications, ${unread} unread, ${running} running tasks` : "Notifications"} className="notification-bell" aria-haspopup="dialog" onClick={() => { setOpen(true); void resource.reload(); void taskResource.reload(); }}>
      <Bell size={18} />{(unread > 0 || running > 0) && <span className="notification-dot" />}
    </IconButton>
    {open && <Modal title="Notifications" close={() => setOpen(false)} className="notification-center">
      <div className="notification-center-tools">
        <p>{filter === "tasks" ? `${running} running ${running === 1 ? "task" : "tasks"}` : unread ? `${unread} unread ${unread === 1 ? "alert" : "alerts"}` : "You're up to date"}</p>
        {filter !== "tasks" && <div className="actions">
          <Button kind="quiet" disabled={!unread || busy} onClick={() => void update("read")}><CheckCheck size={15} />Read all</Button>
          <IconButton label="Clear notifications" disabled={!items.length || busy} onClick={() => void update("dismiss")}><Trash2 size={16} /></IconButton>
        </div>}
      </div>
      <div className="notification-center-filters"><Tabs items={[["all", "All alerts"], ["unread", "Unread"], ["priority", "Priority"], ["tasks", running ? `Tasks (${running})` : "Tasks"]]} value={filter} onChange={setFilter} /></div>
      <div className="notification-center-list">
        {filter === "tasks" ? <>
          <ErrorBox error={taskResource.error} retry={taskResource.reload} />
          {taskResource.loading && !taskResource.data ? <Loading /> : !tasks.length ? <Empty title="No tasks yet" detail="Backups, uploads, downloads, updates and power actions appear here for all panel users." /> : tasks.map(task => <article className="task-entry" key={task.id}>
            <span className={`task-icon ${task.state}`}>
              {task.state === "queued" ? <Clock3 size={18} /> : task.state === "running" ? <LoaderCircle size={18} className="spin" /> : task.state === "failed" ? <XCircle size={18} /> : <Check size={18} />}
            </span>
            <div className="task-copy">
              <div className="notification-entry-meta"><span>{task.kind} · {task.state}</span><time dateTime={task.updatedAt}>{new Date(task.updatedAt).toLocaleString()}</time></div>
              <h3>{task.title}</h3><p>{task.detail || task.phase}</p>
              {task.progress !== null && (task.state === "running" || task.state === "queued") && <progress max={100} value={task.progress} aria-label={`${task.title} progress`} />}
            </div>
          </article>)}
        </> : <>
        <ErrorBox error={resource.error} retry={resource.reload} />
        {resource.loading && !resource.data ? <Loading /> : !filtered.length ? <Empty title={filter === "all" ? "No notifications yet" : "You're all caught up"} detail="Server activity, updates and important alerts will appear here." /> : filtered.map((n, i) => {
          const date = new Date(n.at), group = date.toDateString() === new Date().toDateString() ? "Today" : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
          const previous = i > 0 ? new Date(filtered[i - 1].at).toDateString() : "";
          return <div key={n.id}>
            {date.toDateString() !== previous && <h3 className="notification-day">{group}</h3>}
            <article className={`notification-entry ${n.read ? "" : "unread"}`}>
              <span className={`notification-kind ${n.priority ? "priority" : ""}`}>{n.priority ? <AlertTriangle size={18} /> : <Bell size={18} />}</span>
              <div className="notification-copy">
                <div className="notification-entry-meta"><span>{n.priority ? "Needs attention" : "Server activity"}</span><time dateTime={n.at} title={date.toLocaleString()}>{date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</time></div>
                <h3>{n.title}{!n.read && <i aria-label="Unread" />}</h3><p>{n.body}</p>
                <div className="notification-entry-actions">
                  <Button kind="quiet" onClick={async () => { if (await update("read", n.id)) navigate(n.url); }} disabled={busy}>View details<ArrowUpRight size={14} /></Button>
                  {!n.read && <IconButton label={`Mark ${n.title} as read`} onClick={() => void update("read", n.id)} disabled={busy}><Check size={15} /></IconButton>}
                </div>
              </div>
            </article>
          </div>;
        })}</>}
      </div>
      <footer className="notification-center-footer"><Button kind="quiet" onClick={() => { setOpen(false); go("settings/notifications"); }}><Settings size={16} />Notification settings</Button><span>Alerts stay here when push is off.</span></footer>
    </Modal>}
  </>;
}
