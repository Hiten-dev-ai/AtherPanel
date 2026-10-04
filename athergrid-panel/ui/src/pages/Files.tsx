import { Select } from "../Select";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Download,
  File,
  Folder,
  Home,
  PackageOpen,
  Save,
  Upload,
} from "lucide-react";
import { api, apiUrl, bytes, date, mutate, useResource } from "../api";
import type { FileItem, FileList } from "../types";
import {
  Button,
  Card,
  Empty,
  ErrorBox,
  Field,
  Header,
  IconButton,
  Loading,
  Menu,
  Modal,
  Refresh,
  SearchInput,
  useUI,
} from "../ui";
export function useDirty(dirty: boolean, message = "Discard your unsaved changes?") {
  useEffect(() => {
    if (!dirty) return;
    const before = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const navigate = (e: Event) => {
      if (!window.confirm(message)) e.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    window.addEventListener("panel:navigate", navigate);
    return () => {
      window.removeEventListener("beforeunload", before);
      window.removeEventListener("panel:navigate", navigate);
    };
  }, [dirty, message]);
}
type ImportPreview = {
  root: string; files: number; unpackedBytes: number; topLevel: string[];
  skipped: string[]; sourceSoftware: string; version: string; warnings: string[];
};
type ImportTask = { state: "queued" | "running" | "complete" | "failed"; phase: string; detail: string; progress: number | null };
type DeleteTask = ImportTask & { id: string };
type UploadView = { files: globalThis.File[]; folder: boolean; destination: string; completed: number; replace: boolean; phase: string; error: string };
function sendFile(url: string, file: globalThis.File, progress: (percent: number) => void): Promise<any> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", apiUrl(url));
    request.withCredentials = true;
    request.setRequestHeader("Content-Type", file.name.toLowerCase().endsWith(".zip") && url.includes("server-import") ? "application/zip" : "application/octet-stream");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) progress(Math.round(event.loaded / event.total * 100));
    };
    request.onerror = () => reject(new Error("The upload connection failed."));
    request.onload = () => {
      let result: any;
      try { result = JSON.parse(request.responseText); }
      catch { result = {}; }
      if (request.status === 401) window.dispatchEvent(new Event("session-expired"));
      if (request.status < 200 || request.status >= 300) reject(new Error(result.error || `Upload failed (${request.status}).`));
      else resolve(result);
    };
    request.send(file);
  });
}
export default function Files() {
  const initial = new URLSearchParams(location.hash.split("?")[1]);
  const [path, setPath] = useState(initial.get("path") || ""),
    [query, setQuery] = useState(initial.get("search") || ""),
    [debouncedQuery, setDebouncedQuery] = useState(query.trim()),
    [sort, setSort] = useState("name"),
    [selected, setSelected] = useState<string[]>([]),
    [editor, setEditor] = useState<{ path: string; content: string } | null>(
      null,
    ),
    [transfer, setTransfer] = useState<{
      mode: "copy" | "move";
      items: string[];
    } | null>(null),
    [uploading, setUploading] = useState(false),
    [uploadProgress, setUploadProgress] = useState(0),
    [uploadView, setUploadView] = useState<UploadView | null>(null),
    [deleteTask, setDeleteTask] = useState<DeleteTask | null>(null),
    [deleteError, setDeleteError] = useState(""),
    [importView, setImportView] = useState<{ token: string; preview: ImportPreview; task?: ImportTask } | null>(null),
    [importBusy, setImportBusy] = useState(false),
    [importError, setImportError] = useState("");
  const searching = Boolean(query.trim());
  const resource = useResource<FileList>(
      searching
        ? debouncedQuery ? `/api/v2/files/search?q=${encodeURIComponent(debouncedQuery)}` : null
        : `/api/files/list?path=${encodeURIComponent(path)}`,
    ),
    upload = useRef<HTMLInputElement>(null),
    folderUpload = useRef<HTMLInputElement>(null),
    zipUpload = useRef<HTMLInputElement>(null),
    stopUpload = useRef(false),
    { act, toast, run } = useUI();
  useDirty(uploading, "An upload is in progress. Leave this page and interrupt it?");
  const deleting = Boolean(deleteTask && ["queued", "running"].includes(deleteTask.state));
  useEffect(() => {
    if (!deleteTask || !["queued", "running"].includes(deleteTask.state)) return;
    let active = true, polling = false;
    const poll = async () => {
      if (polling) return;
      polling = true;
      try {
        const result = await api<{ items: DeleteTask[] }>("/api/v2/tasks");
        const task = result.items.find(item => item.id === deleteTask.id);
        if (active && task) {
          setDeleteTask(task); setDeleteError("");
          if (["complete", "failed"].includes(task.state)) void resource.reload();
        }
      } catch (error) { if (active) setDeleteError(`Could not refresh delete progress: ${(error as Error).message}`); }
      finally { polling = false; }
    };
    void poll();
    const timer = window.setInterval(poll, 1500);
    return () => { active = false; window.clearInterval(timer); };
  }, [deleteTask?.id, deleteTask?.state, resource.reload]);
  useEffect(() => {
    if (!importView?.task || !["queued", "running"].includes(importView.task.state)) return;
    const timer = window.setInterval(async () => {
      try {
        const result = await api<{ task: ImportTask }>(`/api/v2/server-import/status?token=${encodeURIComponent(importView.token)}`);
        setImportView((current) => current?.token === importView.token ? { ...current, task: result.task } : current);
        if (result.task?.state === "complete") void resource.reload();
      } catch (error) { setImportError((error as Error).message); }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [importView?.token, importView?.task?.state]);
  useEffect(() => {
    setSelected([]);
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query, path]);
  const navigate = (destination: string) => { setPath(destination); setQuery(""); };
  const relative = (name: string) => [path, name].filter(Boolean).join("/");
  const filePath = (file: FileItem) => file.path ?? relative(file.name);
  const loading = resource.loading || (searching && query.trim() !== debouncedQuery);
  const items = (loading ? [] : [...(resource.data?.items || [])])
    .sort(
      (a, b) =>
        Number(b.isDirectory) - Number(a.isDirectory) ||
        (sort === "size"
          ? b.sizeBytes - a.sizeBytes
          : sort === "modified"
            ? new Date(b.mtime).getTime() - new Date(a.mtime).getTime()
            : a.name.localeCompare(b.name) || filePath(a).localeCompare(filePath(b))),
    );
  async function open(f: FileItem) {
    if (f.isDirectory) {
      navigate(filePath(f));
      return;
    }
    if (
      !/\.(txt|log|json|ya?ml|properties|conf|cfg|toml|md|csv|ini|xml|mcmeta|sk)$/i.test(
        f.name,
      )
    ) {
      toast("This file is binary. Use Download to open it locally.", "error");
      return;
    }
    await run(
      async () =>
        setEditor(
          await api<{ path: string; content: string }>(
            `/api/files/read?path=${encodeURIComponent(filePath(f))}`,
          ),
        ),
      "",
    );
  }
  function create(type: string) {
    act({
      title: type === "directory" ? "New folder" : "New file",
      fields: [{ name: "name", label: "Name" }],
      onSubmit: (v) =>
        mutate("/api/files/create", { path, name: v.name, type }),
      after: resource.reload,
    });
  }
  function remove(paths: string[]) {
    if (deleting) return;
    act({
      title: `Delete ${paths.length === 1 ? "item" : `${paths.length} items`}?`,
      description:
        "The panel creates one safety backup, then permanently removes the selected files in the background. Follow progress here or in Tasks.",
      danger: true,
      submit: "Delete",
      onSubmit: async () => {
        const result = await mutate<{ task: DeleteTask }>("/api/files/delete", { paths });
        setDeleteTask(result.task); setDeleteError(""); setSelected([]);
      },
    });
  }
  function chooseUpload(files: globalThis.FileList | null, folder = false) {
    if (!files?.length) return;
    setUploadView({ files: Array.from(files), folder, destination: path, completed: 0, replace: false, phase: "Ready to upload", error: "" });
    setUploadProgress(0);
    if (upload.current) upload.current.value = "";
    if (folderUpload.current) folderUpload.current.value = "";
  }
  async function uploadFiles() {
    if (!uploadView || uploading) return;
    const view = uploadView, chosen = view.files.slice(view.completed);
    if (!chosen.length) return;
    const update = (changes: Partial<UploadView>) => setUploadView(current => current ? { ...current, ...changes } : current);
    setUploading(true);
    setUploadProgress(0);
    stopUpload.current = false;
    update({ error: "", phase: "Preparing safety backup" });
    let batchId = "";
    let completed = view.completed;
    try {
      if (view.folder || chosen.length > 1) {
        if (chosen.length > 20_000) throw new Error("Choose no more than 20,000 files at once.");
        const batch = await mutate<{ batchId: string }>("/api/v2/files/upload-batch/start", { total: chosen.length });
        batchId = batch.batchId;
      }
      for (const file of chosen) {
        if (stopUpload.current) throw new Error("Upload stopped. Completed files are kept; you can upload the remaining files.");
        const relativePath = view.folder ? (file.webkitRelativePath || file.name).replaceAll("\\", "/") : file.name;
        const parts = relativePath.split("/");
        const filename = parts.pop() || "";
        const destination = [view.destination, ...parts].filter(Boolean).join("/");
        const parameters = new URLSearchParams({ path: destination, filename, overwrite: view.replace ? "1" : "0", ...(batchId ? { batchId } : {}) });
        update({ phase: `Uploading ${completed + 1} of ${view.files.length}: ${relativePath}` });
        await sendFile(`/api/v2/files/upload?${parameters}`, file,
          (percent) => {
            setUploadProgress(Math.round((completed + percent / 100) / view.files.length * 100));
            if (percent === 100) update({ phase: `Saving ${relativePath}${batchId ? "" : " and creating its safety backup"}` });
          });
        completed++;
        update({ completed });
        setUploadProgress(Math.round(completed / view.files.length * 100));
      }
      update({ phase: "Finalizing upload" });
      if (batchId) await mutate("/api/v2/files/upload-batch/finish", { batchId });
      update({ phase: "Upload complete" });
      toast("Upload complete.");
    } catch (e) {
      if (batchId) await mutate("/api/v2/files/upload-batch/abort", { batchId }).catch(() => {});
      update({ phase: "Upload paused", error: (e as Error).message });
    } finally {
      setUploading(false);
      await resource.reload();
    }
  }
  async function uploadServerZip(files: globalThis.FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".zip")) { toast("Choose a ZIP archive.", "error"); return; }
    setUploading(true); setUploadProgress(0); setImportError("");
    try {
      const result = await sendFile("/api/v2/server-import/upload", file, setUploadProgress);
      setImportView(result);
    } catch (error) { toast((error as Error).message, "error"); }
    finally { setUploading(false); setUploadProgress(0); if (zipUpload.current) zipUpload.current.value = ""; }
  }
  return (
    <>
        <input
          type="file"
          multiple
          ref={upload}
          hidden
          onChange={(e) => chooseUpload(e.target.files)}
        />
        <input
          type="file"
          ref={folderUpload}
          hidden
          {...{ webkitdirectory: "", directory: "" }}
          onChange={(e) => chooseUpload(e.target.files, true)}
        />
        <input
          type="file"
          accept=".zip,application/zip"
          ref={zipUpload}
          hidden
          onChange={(e) => void uploadServerZip(e.target.files)}
        />
      <ErrorBox error={resource.error} retry={resource.reload} />
      {deleteTask && <div className="file-job" role="status">
        <strong>{deleteTask.state === "complete" ? "Delete complete" : deleteTask.state === "failed" ? "Delete failed" : deleteTask.phase}</strong>
        {deleting && <progress max={100} value={deleteTask.progress ?? undefined} aria-label="Delete progress" />}
        {deleteTask.detail && <p>{deleteTask.detail}</p>}
        <ErrorBox error={deleteError} />
        <p className="muted">This job also appears in the notification center under Tasks.</p>
        {!deleting && <Button kind="quiet" onClick={() => { setDeleteTask(null); setDeleteError(""); }}>Dismiss</Button>}
      </div>}
      <Card className={`file-manager${searching ? " file-search" : ""}`}>
        <div className="files-toolbar">
          <IconButton
            label="Parent folder"
            disabled={!path}
            onClick={() => navigate(path.split("/").slice(0, -1).join("/"))}
          >
            <ArrowLeft size={16} />
          </IconButton>
          <nav className="breadcrumbs" aria-label="Folder path">
            <button aria-label="Server root" onClick={() => navigate("")}>
              <Home size={15} />
            </button>
            {path
              .split("/")
              .filter(Boolean)
              .map((part, i) => (
                <span key={i}>
                  <ChevronRight size={13} />
                  <button
                    title={part}
                    onClick={() =>
                      navigate(
                        path
                          .split("/")
                          .slice(0, i + 1)
                          .join("/"),
                      )
                    }
                  >
                    {part}
                  </button>
                </span>
              ))}
          </nav>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search all server files…"
          />
          <Select
            value={sort}
            aria-label="Sort files"
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="name">Name</option>
            <option value="modified">Modified</option>
            <option value="size">Size</option>
          </Select>
        <Refresh onClick={resource.reload} />
        <Menu label="Add files">
          <button onClick={() => upload.current?.click()} disabled={uploading}>
            <Upload size={15} />
            Upload files
          </button>
          <button onClick={() => folderUpload.current?.click()} disabled={uploading}>
            <Folder size={15} />
            Upload folder
          </button>
          <button onClick={() => zipUpload.current?.click()} disabled={uploading}>
            <PackageOpen size={15} />
            Import server ZIP
          </button>
          <button onClick={() => create("directory")}>
            <Folder size={15} />
            New folder
          </button>
          <button onClick={() => create("file")}>
            <File size={15} />
            New file
          </button>
        </Menu>
        </div>
        {searching && !loading && !resource.error && (
          <div className="list-footer" role="status">
            {resource.data?.truncated
              ? "Search limit reached. Use a more specific name or path."
              : `Searching all server folders · ${items.length} matches`}
            {Boolean(resource.data?.skippedDirectories) && " · Some folders could not be read."}
          </div>
        )}
        {Boolean(selected.length) && (
          <div className="selection-bar">
            <span>{selected.length} selected</span>
            <Button
              onClick={() => setTransfer({ mode: "copy", items: selected })}
            >
              Copy
            </Button>
            <Button
              onClick={() => setTransfer({ mode: "move", items: selected })}
            >
              Move
            </Button>
            <Button kind="danger quiet" disabled={deleting} onClick={() => remove(selected)}>
              Delete
            </Button>
            <Button kind="quiet" onClick={() => setSelected([])}>
              Cancel
            </Button>
          </div>
        )}
        <div className="file-row file-head">
          <input
            type="checkbox"
            aria-label="Select all visible files"
            checked={
              items.length > 0 &&
              items.every((i) => selected.includes(filePath(i)))
            }
            onChange={(e) =>
              setSelected(
                e.target.checked ? items.map(filePath) : [],
              )
            }
          />
          <span>Name</span>
          <span>Size</span>
          <span>Modified</span>
          <span />
        </div>
        {loading ? (
          <Loading />
        ) : (
          items.map((f) => (
            <div className="file-row" key={filePath(f)}>
              <input
                type="checkbox"
                aria-label={`Select ${filePath(f)}`}
                checked={selected.includes(filePath(f))}
                onChange={(e) =>
                  setSelected((s) =>
                    e.target.checked
                      ? [...s, filePath(f)]
                      : s.filter((p) => p !== filePath(f)),
                  )
                }
              />
              <button
                className="file-name"
                onClick={() => open(f)}
                title={filePath(f)}
              >
                {f.isDirectory ? (
                  <Folder size={18} className="folder-icon" />
                ) : (
                  <File size={18} />
                )}
                <span>
                  {f.name}
                  <small>{searching ? filePath(f) : f.isDirectory ? "Folder" : bytes(f.sizeBytes)}</small>
                </span>
              </button>
              <span className="file-size">
                {f.isDirectory ? "—" : bytes(f.sizeBytes)}
              </span>
              <span className="file-date">{date(f.mtime)}</span>
              <Menu label={`Actions for ${filePath(f)}`}>
                <button onClick={() => open(f)}>
                  {f.isDirectory ? "Open folder" : "Edit file"}
                </button>
                {!f.isDirectory && (
                  <a
                    href={apiUrl(
                      `/api/files/download?path=${encodeURIComponent(filePath(f))}`,
                    )}
                    download
                  >
                    <Download size={15} />
                    Download
                  </a>
                )}
                <button
                  onClick={() =>
                    act({
                      title: "Rename",
                      fields: [{ name: "name", label: "Name", value: f.name }],
                      onSubmit: (v) => {
                        if (
                          v.name.includes("/") ||
                          v.name.includes("\\") ||
                          v.name === ".."
                        )
                          throw new Error(
                            "Enter a name without path separators.",
                          );
                        return mutate("/api/files/move", {
                          sourcePath: filePath(f),
                          destPath: [...filePath(f).split("/").slice(0, -1), v.name].join("/"),
                        });
                      },
                      after: resource.reload,
                    })
                  }
                >
                  Rename
                </button>
                <button
                  onClick={() =>
                    setTransfer({ mode: "copy", items: [filePath(f)] })
                  }
                >
                  Copy to…
                </button>
                <button
                  onClick={() =>
                    setTransfer({ mode: "move", items: [filePath(f)] })
                  }
                >
                  Move to…
                </button>
                <button
                  className="danger-text"
                  disabled={deleting}
                  onClick={() => remove([filePath(f)])}
                >
                  Delete
                </button>
              </Menu>
            </div>
          ))
        )}
        {!loading && !items.length && (
          <Empty
            title={query ? "No matching files" : "This folder is empty"}
            detail={
              query
                ? "Try another filename."
                : "Add a file or create a folder to get started."
            }
          />
        )}
        <div className="list-footer">
          {uploading ? `Uploading ${uploadProgress}%` : `${items.length} items`}
        </div>
      </Card>
      {editor && (
        <TextEditor
          file={editor}
          close={() => setEditor(null)}
          saved={resource.reload}
        />
      )}{" "}
      {transfer && (
        <Transfer
          {...transfer}
          initialPath={path}
          close={() => setTransfer(null)}
          done={() => {
            setSelected([]);
            void resource.reload();
          }}
        />
      )}
      {uploadView && <Modal title="Upload files" close={() => setUploadView(null)} busy={uploading} className="upload-dialog">
        <div className="modal-body">
          <p className="upload-destination">Destination: <strong>/{uploadView.destination || ""}</strong></p>
          <p>{uploadView.files.length} files · {bytes(uploadView.files.reduce((total, file) => total + file.size, 0))} · {uploadView.completed} uploaded</p>
          <ul className="upload-file-list" aria-label="Files to upload">
            {uploadView.files.slice(0, 100).map((file, index) => <li key={index}>
              <span>{uploadView.folder ? file.webkitRelativePath || file.name : file.name}</span>
              <small>{index < uploadView.completed ? "Uploaded" : bytes(file.size)}</small>
            </li>)}
          </ul>
          {uploadView.files.length > 100 && <p className="muted">And {uploadView.files.length - 100} more files.</p>}
          {uploadView.completed < uploadView.files.length && <label className="upload-replace">
            <input type="checkbox" checked={uploadView.replace} disabled={uploading} onChange={e => setUploadView(current => current ? { ...current, replace: e.target.checked } : current)} />
            Replace files with the same name
          </label>}
          <p className="muted">Existing files are protected unless replacement is enabled. A safety backup is created before changes. Folders retain their structure.</p>
          <div className="import-progress" role="status">
            <strong>{uploadView.phase}</strong>
            {uploading && <progress max={100} value={uploadView.phase === "Preparing safety backup" ? undefined : uploadProgress} aria-label="Upload progress" />}
          </div>
          <ErrorBox error={uploadView.error} />
        </div>
        <div className="modal-footer">
          {uploading ? <Button onClick={() => { stopUpload.current = true; setUploadView(current => current ? { ...current, phase: "Stopping after the current file" } : current); }} disabled={stopUpload.current}>Stop after current file</Button> : <Button onClick={() => setUploadView(null)}>{uploadView.completed === uploadView.files.length ? "Done" : "Cancel"}</Button>}
          {uploadView.completed < uploadView.files.length && <Button kind="primary" busy={uploading} onClick={() => void uploadFiles()}>{uploadView.completed ? "Upload remaining files" : "Upload"}</Button>}
        </div>
      </Modal>}
      {importView && <Modal title="Import server ZIP" close={() => setImportView(null)} busy={importBusy}>
        <div className="modal-body server-import-preview">
          <p><strong>{importView.preview.sourceSoftware} {importView.preview.version}</strong> · {importView.preview.files} files · {bytes(importView.preview.unpackedBytes)} extracted</p>
          <p>The bundled <code>server.jar</code> matches the installed version and build exactly.</p>
          <p><strong>This replaces every active server file.</strong> The panel first creates a verified backup, then keeps the previous directory outside the active server path for rollback. The server must be stopped.</p>
          {importView.preview.topLevel.length > 0 && <p className="muted">ZIP contents: {importView.preview.topLevel.slice(0, 12).join(", ")}{importView.preview.topLevel.length > 12 ? "…" : ""}</p>}
          {importView.preview.warnings.map((warning) => <p className="muted" key={warning}>{warning}</p>)}
          {importView.task && <div className="import-progress" role="status"><strong>{importView.task.phase}</strong>{importView.task.progress !== null && <progress max={100} value={importView.task.progress} />}{importView.task.detail && <p>{importView.task.detail}</p>}</div>}
          <ErrorBox error={importError} />
        </div>
        <div className="modal-footer">
          <Button onClick={() => setImportView(null)}>Close</Button>
          {!importView.task && <Button kind="danger" busy={importBusy} onClick={async () => {
            setImportBusy(true); setImportError("");
            try {
              await mutate("/api/v2/server-import/apply", { token: importView.token });
              setImportView((current) => current ? { ...current, task: { state: "queued", phase: "Waiting for backup", detail: "", progress: null } } : current);
            } catch (error) { setImportError((error as Error).message); }
            finally { setImportBusy(false); }
          }}>Back up and replace files</Button>}
        </div>
      </Modal>}
    </>
  );
}
export function TextEditor({
  file,
  close,
  saved,
  endpoint = "/api/files/save",
}: {
  file: { path: string; content: string };
  close: () => void;
  saved?: () => void;
  endpoint?: string;
}) {
  const [content, setContent] = useState(file.content),
    [original, setOriginal] = useState(file.content),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const dirty = content !== original;
  useDirty(dirty);
  function dismiss() {
    if (!dirty || window.confirm("Discard your unsaved changes?")) close();
  }
  return (
    <Modal title={file.path} close={dismiss} wide busy={busy}>
      <div className="editor-body">
        <textarea
          className="code-editor"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          spellCheck={false}
          aria-label="File content"
        />
        <ErrorBox error={error} />
      </div>
      <div className="modal-footer">
        <span className="muted">
          {dirty ? "Unsaved changes" : "All changes saved"}
        </span>
        <Button onClick={dismiss} disabled={busy}>
          Close
        </Button>
        <Button
          kind="primary"
          busy={busy}
          disabled={!dirty}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await mutate(endpoint, { path: file.path, content });
              setOriginal(content);
              saved?.();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Save size={16} />
          Save file
        </Button>
      </div>
    </Modal>
  );
}
function Transfer({
  mode,
  items,
  initialPath,
  close,
  done,
}: {
  mode: "copy" | "move";
  items: string[];
  initialPath: string;
  close: () => void;
  done: () => void;
}) {
  const [path, setPath] = useState(initialPath),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const resource = useResource<FileList>(
    `/api/files/list?path=${encodeURIComponent(path)}`,
  );
  return (
    <Modal
      title={`${mode === "copy" ? "Copy" : "Move"} ${items.length} item${items.length === 1 ? "" : "s"}`}
      close={close}
      busy={busy}
    >
      <div className="modal-body">
        <Field label="Destination">
          <input value={`/${path}`} readOnly />
        </Field>
        <Button
          disabled={!path}
          onClick={() => setPath(path.split("/").slice(0, -1).join("/"))}
        >
          <ArrowLeft size={15} />
          Parent folder
        </Button>
        <ErrorBox error={error || resource.error} />
        {resource.loading ? (
          <Loading />
        ) : (
          <div className="folder-list">
            {resource.data?.items
              .filter((f) => f.isDirectory)
              .map((f) => (
                <button
                  key={f.name}
                  onClick={() =>
                    setPath([path, f.name].filter(Boolean).join("/"))
                  }
                >
                  <Folder size={17} />
                  <span>{f.name}</span>
                  <ChevronRight size={15} />
                </button>
              ))}
          </div>
        )}
      </div>
      <div className="modal-footer">
        <Button onClick={close} disabled={busy}>
          Cancel
        </Button>
        <Button
          kind="primary"
          busy={busy}
          disabled={resource.loading || Boolean(resource.error)}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await mutate(`/api/files/${mode}`, { items, targetDir: path });
              done();
              close();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {mode === "copy" ? "Copy" : "Move"} here
        </Button>
      </div>
    </Modal>
  );
}
