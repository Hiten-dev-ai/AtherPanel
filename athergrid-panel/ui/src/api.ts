import { useCallback, useEffect, useRef, useState } from "react";
let selectedServer = "";
let cacheGeneration = 0;
const resourceCache = new Map<string, { time: number; data: unknown }>();
const pendingReads = new Map<string, Promise<unknown>>();
function cached<T>(key: string) {
  const entry = resourceCache.get(key);
  return entry && Date.now() - entry.time < 30000 ? (entry.data as T) : null;
}

export function selectServer(id: string) {
  selectedServer = id;
}
export function apiUrl(path: string) {
  return selectedServer
    ? `${path}${path.includes("?") ? "&" : "?"}serverId=${encodeURIComponent(selectedServer)}`
    : path;
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (selectedServer && !headers.has("X-Server-Id"))
    headers.set("X-Server-Id", selectedServer);
  const response = await fetch(path, {
    ...options,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response
    .json()
    .catch(() => ({ error: "Unexpected response. Please retry." }));
  if (!response.ok) {
    if (response.status === 401 && !path.includes("/auth/"))
      window.dispatchEvent(new Event("session-expired"));
    throw new Error(data.error || `Request failed (${response.status}).`);
  }
  if (data.success === false)
    throw new Error(
      data.error || data.message || "The operation did not complete.",
    );
  return data;
}
export function mutate<T = { message?: string }>(
  path: string,
  body?: unknown,
  method = "POST",
) {
  resourceCache.clear();
  cacheGeneration++;
  return api<T>(path, {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}
export function useResource<T>(path: string | null, interval = 0) {
  const key = selectedServer + ":" + path;
  const [data, setData] = useState<T | null>(() => cached<T>(key)),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(!cached<T>(key));
  const request = useRef(0),
    active = useRef(true),
    inFlight = useRef(false);
  const reload = useCallback(async () => {
    if (!path) {
      setLoading(false);
      return;
    }
    const current = ++request.current;
    inFlight.current = true;
    try {
      const generation = cacheGeneration,
        requestKey = key + ":" + generation;
      let work = pendingReads.get(requestKey) as Promise<T> | undefined;
      if (!work) {
        work = api<T>(path);
        pendingReads.set(requestKey, work);
        void work
          .finally(() => pendingReads.delete(requestKey))
          .catch(() => {});
      }
      const next = await work;
      if (generation === cacheGeneration) {
        resourceCache.set(key, { time: Date.now(), data: next });
        if (resourceCache.size > 200)
          resourceCache.delete(resourceCache.keys().next().value!);
      }
      if (active.current && current === request.current) {
        setData(next);
        setError("");
      }
    } catch (e) {
      if (active.current && current === request.current)
        setError((e as Error).message);
    } finally {
      if (active.current && current === request.current) {
        setLoading(false);
        inFlight.current = false;
      }
    }
  }, [path, key]);
  useEffect(() => {
    active.current = true;
    const existing = cached<T>(key);
    setData(existing);
    setLoading(Boolean(path) && !existing);
    void reload();
    const refresh = () => {
      if (!document.hidden && !inFlight.current) void reload();
    };
    const timer = interval ? window.setInterval(refresh, interval) : undefined;
    if (interval) document.addEventListener("visibilitychange", refresh);
    return () => {
      active.current = false;
      ++request.current;
      inFlight.current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [reload, interval]);
  return { data, error, loading, reload, setData };
}
export function bytes(n: number) {
  if (!n) return "0 B";
  const unit = Math.min(3, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** unit).toFixed(unit ? 1 : 0)} ${["B", "KB", "MB", "GB"][unit]}`;
}
export const ram = (n: number) =>
  n >= 1024 ? `${(n / 1024).toFixed(1)} GB` : `${n} MB`;
export const date = (v: string) =>
  new Date(v).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
export const title = (v: string) =>
  v
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
export function base64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.readAsDataURL(file);
  });
}
