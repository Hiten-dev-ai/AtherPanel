import { Select } from "../Select";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Download,
  File,
  Folder,
  Home,
  Save,
  Upload,
} from "lucide-react";
import { api, apiUrl, base64, bytes, date, mutate, useResource } from "../api";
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
export function useDirty(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const before = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const navigate = (e: Event) => {
      if (!window.confirm("Discard your unsaved changes?")) e.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    window.addEventListener("panel:navigate", navigate);
    return () => {
      window.removeEventListener("beforeunload", before);
      window.removeEventListener("panel:navigate", navigate);
    };
  }, [dirty]);
}
export default function Files() {
  const initial = new URLSearchParams(location.hash.split("?")[1]);
  const [path, setPath] = useState(initial.get("path") || ""),
    [query, setQuery] = useState(initial.get("search") || ""),
    [sort, setSort] = useState("name"),
    [selected, setSelected] = useState<string[]>([]),
    [editor, setEditor] = useState<{ path: string; content: string } | null>(
      null,
    ),
    [transfer, setTransfer] = useState<{
      mode: "copy" | "move";
      items: string[];
    } | null>(null),
    [uploading, setUploading] = useState(false);
  const resource = useResource<FileList>(
      `/api/files/list?path=${encodeURIComponent(path)}`,
    ),
    upload = useRef<HTMLInputElement>(null),
    { act, toast, run } = useUI();
  useEffect(() => {
    setSelected([]);
    setQuery(
      path === (initial.get("path") || "") ? initial.get("search") || "" : "",
    );
  }, [path]);
  const relative = (name: string) => [path, name].filter(Boolean).join("/");
  const items = (resource.data?.items || [])
    .filter((f) => f.name.toLowerCase().includes(query.toLowerCase()))
    .sort(
      (a, b) =>
        Number(b.isDirectory) - Number(a.isDirectory) ||
        (sort === "size"
          ? b.sizeBytes - a.sizeBytes
          : sort === "modified"
            ? new Date(b.mtime).getTime() - new Date(a.mtime).getTime()
            : a.name.localeCompare(b.name)),
    );
  async function open(f: FileItem) {
    if (f.isDirectory) {
      setPath(relative(f.name));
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
            `/api/files/read?path=${encodeURIComponent(relative(f.name))}`,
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
    act({
      title: `Delete ${paths.length === 1 ? "item" : `${paths.length} items`}?`,
      description:
        "These files will be permanently removed from this server. Make sure you have a backup.",
      danger: true,
      submit: "Delete",
      onSubmit: async () => {
        try {
          for (const path of paths) await mutate("/api/files/delete", { path });
        } finally {
          setSelected([]);
          await resource.reload();
        }
      },
    });
  }
  async function uploadFiles(files: FileList | globalThis.FileList | null) {
    if (!files || !("length" in files)) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        if (file.size > 35 * 1024 * 1024)
          throw new Error(`${file.name} exceeds the 35 MB upload limit.`);
        if (
          resource.data?.items.some((x) => x.name === file.name) &&
          !window.confirm(`Replace existing ${file.name}?`)
        )
          continue;
        await mutate("/api/files/upload", {
          path,
          filename: file.name,
          contentBase64: await base64(file),
        });
      }
      toast("Upload complete.");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setUploading(false);
      await resource.reload();
      if (upload.current) upload.current.value = "";
    }
  }
  return (
    <>
        <input
          type="file"
          multiple
          ref={upload}
          hidden
          onChange={(e) => void uploadFiles(e.target.files)}
        />
      <ErrorBox error={resource.error} retry={resource.reload} />
      <Card className="file-manager">
        <div className="files-toolbar">
          <IconButton
            label="Parent folder"
            disabled={!path}
            onClick={() => setPath(path.split("/").slice(0, -1).join("/"))}
          >
            <ArrowLeft size={16} />
          </IconButton>
          <nav className="breadcrumbs" aria-label="Folder path">
            <button aria-label="Server root" onClick={() => setPath("")}>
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
                      setPath(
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
            placeholder="Search files…"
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
            <Button kind="danger quiet" onClick={() => remove(selected)}>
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
              items.every((i) => selected.includes(relative(i.name)))
            }
            onChange={(e) =>
              setSelected(
                e.target.checked ? items.map((i) => relative(i.name)) : [],
              )
            }
          />
          <span>Name</span>
          <span>Size</span>
          <span>Modified</span>
          <span />
        </div>
        {resource.loading ? (
          <Loading />
        ) : (
          items.map((f) => (
            <div className="file-row" key={f.name}>
              <input
                type="checkbox"
                aria-label={`Select ${f.name}`}
                checked={selected.includes(relative(f.name))}
                onChange={(e) =>
                  setSelected((s) =>
                    e.target.checked
                      ? [...s, relative(f.name)]
                      : s.filter((p) => p !== relative(f.name)),
                  )
                }
              />
              <button
                className="file-name"
                onClick={() => open(f)}
                title={f.name}
              >
                {f.isDirectory ? (
                  <Folder size={18} className="folder-icon" />
                ) : (
                  <File size={18} />
                )}
                <span>
                  {f.name}
                  <small>{f.isDirectory ? "Folder" : bytes(f.sizeBytes)}</small>
                </span>
              </button>
              <span className="file-size">
                {f.isDirectory ? "—" : bytes(f.sizeBytes)}
              </span>
              <span className="file-date">{date(f.mtime)}</span>
              <Menu label={`Actions for ${f.name}`}>
                <button onClick={() => open(f)}>
                  {f.isDirectory ? "Open folder" : "Edit file"}
                </button>
                {!f.isDirectory && (
                  <a
                    href={apiUrl(
                      `/api/files/download?path=${encodeURIComponent(relative(f.name))}`,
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
                          sourcePath: relative(f.name),
                          destPath: relative(v.name),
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
                    setTransfer({ mode: "copy", items: [relative(f.name)] })
                  }
                >
                  Copy to…
                </button>
                <button
                  onClick={() =>
                    setTransfer({ mode: "move", items: [relative(f.name)] })
                  }
                >
                  Move to…
                </button>
                <button
                  className="danger-text"
                  onClick={() => remove([relative(f.name)])}
                >
                  Delete
                </button>
              </Menu>
            </div>
          ))
        )}
        {!resource.loading && !items.length && (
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
          {uploading ? "Uploading…" : `${items.length} items`}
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
          close={() => setTransfer(null)}
          done={() => {
            setSelected([]);
            void resource.reload();
          }}
        />
      )}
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
  close,
  done,
}: {
  mode: "copy" | "move";
  items: string[];
  close: () => void;
  done: () => void;
}) {
  const initial = new URLSearchParams(location.hash.split("?")[1]);
  const [path, setPath] = useState(initial.get("path") || ""),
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
