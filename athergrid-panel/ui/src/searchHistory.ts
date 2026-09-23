// Android Back removes this temporary entry before navigation changes route.
const marker = "atherpanelSearch";
let entry: { id: string; close: () => void } | undefined;
let closing = false;
let afterClose: (() => void) | undefined;

function finish() {
  const close = entry?.close;
  const next = afterClose;
  entry = undefined;
  closing = false;
  afterClose = undefined;
  window.removeEventListener("popstate", finish);
  close?.();
  next?.();
}

export function openSearchHistory(close: () => void) {
  if (closing) return false;
  if (entry) return true;
  const id = crypto.randomUUID();
  history.pushState({ ...history.state, [marker]: id }, "");
  entry = { id, close };
  window.addEventListener("popstate", finish);
  return true;
}

export function dismissSearchHistory(next?: () => void) {
  if (!entry) return false;
  if (next) afterClose = next;
  if (closing) return true;
  entry.close();
  if (history.state?.[marker] === entry.id) {
    closing = true;
    history.back();
  } else finish();
  return true;
}
