import { Select } from "./Select";
import { lockPageScroll } from "./scrollLock";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
  type ButtonHTMLAttributes,
} from "react";
import {
  Check,
  ChevronRight,
  Copy,
  LoaderCircle,
  RefreshCw,
  Search,
  X,
  AlertCircle,
  Inbox,
} from "lucide-react";

export function Button({
  children,
  kind = "",
  busy,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: string;
  busy?: boolean;
}) {
  return (
    <button
      {...props}
      type={props.type || "button"}
      className={`button ${kind} ${props.className || ""}`}
      disabled={props.disabled || busy}
    >
      {busy && <LoaderCircle size={16} className="spin" />}
      {children}
    </button>
  );
}
export function IconButton({
  label,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <Button
      {...props}
      className={`icon-button ${props.className || ""}`}
      aria-label={label}
      title={label}
    >
      {children}
    </Button>
  );
}
export function Header({
  title,
  description,
  children,
  showTitle = false,
}: {
  showTitle?: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className={showTitle ? "page-heading" : "page-actions"}>
      {showTitle && (
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
      )}
      <div className="actions">{children}</div>
    </header>
  );
}
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={`card ${className}`}>{children}</section>;
}
export function Empty({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Inbox size={26} />
      <strong>{title}</strong>
      {detail && <p>{detail}</p>}
      {children}
    </div>
  );
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle size={20} className="spin" />
      Loading…
    </div>
  );
}
export function ErrorBox({
  error,
  retry,
}: {
  error: string;
  retry?: () => void;
}) {
  return error ? (
    <div className="error-box" role="alert">
      <AlertCircle size={18} />
      <span>{error}</span>
      {retry && <Button onClick={retry}>Retry</Button>}
    </div>
  ) : null;
}
export function Refresh({
  onClick,
  busy = false,
}: {
  onClick: () => void;
  busy?: boolean;
}) {
  return (
    <IconButton label="Refresh" onClick={onClick} disabled={busy}>
      <RefreshCw size={16} className={busy ? "spin" : ""} />
    </IconButton>
  );
}
export function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
}: {
  value: string;
  onChange: (s: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="search">
      <Search size={16} />
      <input
        aria-label={placeholder.replace("…", "")}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
        >
          <X size={14} />
        </button>
      )}
    </label>
  );
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Toggle({
  label,
  detail,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="toggle-row">
      <span>
        <strong>{label}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
      />
      <span className="toggle-track" aria-hidden="true" />
    </label>
  );
}
export function Tabs({
  items,
  value,
  onChange,
}: {
  items: [string, string][];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="tabs" aria-label="Sections">
      {items.map(([id, label]) => (
        <button
          type="button"
          key={id}
          className={value === id ? "active" : ""}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
export function Badge({
  children,
  good = false,
}: {
  children: ReactNode;
  good?: boolean;
}) {
  return <span className={`badge ${good ? "good" : ""}`}>{children}</span>;
}
export function CopyButton({
  value,
  label,
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  const { toast } = useUI();
  return (
    <Button
      kind="quiet"
      title="Copy address"
      aria-label={`Copy ${label || value}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          toast(
            "Could not copy. Select and copy the address manually.",
            "error",
          );
        }
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      <span className="truncate">{label || value}</span>
    </Button>
  );
}
export function Modal({
  title,
  children,
  close,
  wide = false,
  busy = false,
  className = "",
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
  busy?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const node = ref.current!;
    const unlock = lockPageScroll();
    node.showModal();
    return () => { node.close(); unlock(); };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? "wide" : ""} ${className}`}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          const b = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < b.left ||
            e.clientX > b.right ||
            e.clientY < b.top ||
            e.clientY > b.bottom
          )
            close();
        }
      }}
    >
      <div className="modal-header">
        <h2 id={id}>{title}</h2>
        <IconButton label="Close dialog" onClick={close} disabled={busy}>
          <X size={18} />
        </IconButton>
      </div>
      {children}
    </dialog>
  );
}
type ActionField = {
  name: string;
  label: string;
  value?: string | number;
  type?: string;
  required?: boolean;
  min?: number;
  max?: number;
  options?: [string, string][];
  hint?: string;
};
type Action = {
  title: string;
  description?: string;
  fields?: ActionField[];
  submit?: string;
  danger?: boolean;
  onSubmit: (values: Record<string, string>) => Promise<unknown>;
  after?: () => void | Promise<void>;
};
const UIContext = createContext<{
  toast: (text: string, kind?: string) => void;
  act: (action: Action) => void;
  run: (work: () => Promise<unknown>, message?: string) => Promise<boolean>;
}>({ toast: () => {}, act: () => {}, run: async () => false });
export const useUI = () => useContext(UIContext);
export function UIProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<
      { id: number; text: string; kind: string }[]
    >([]),
    [action, setAction] = useState<Action | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  function toast(text: string, kind = "success") {
    const id = Date.now() + Math.random();
    setMessages((m) => [...m.slice(-2), { id, text, kind }]);
    setTimeout(() => setMessages((m) => m.filter((x) => x.id !== id)), 2500);
  }
  async function run(work: () => Promise<unknown>, message = "Saved.") {
    try {
      await work();
      if (message) toast(message);
      return true;
    } catch (e) {
      toast((e as Error).message, "error");
      return false;
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!action || busy) return;
    const values = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    setBusy(true);
    setError("");
    try {
      const result = (await action.onSubmit(values)) as
        | { message?: string }
        | undefined;
      await action.after?.();
      setAction(null);
      toast(result?.message || "Done.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const close = (e: MouseEvent) => {
      document.querySelectorAll("details[open]").forEach((d) => {
        if (!d.contains(e.target as Node)) d.removeAttribute("open");
      });
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape")
        document
          .querySelectorAll("details[open]")
          .forEach((d) => d.removeAttribute("open"));
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return (
    <UIContext.Provider
      value={{
        toast,
        act: (a) => {
          setError("");
          setAction(a);
        },
        run,
      }}
    >
      {children}
      <div className="toast-stack" aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={`toast ${m.kind}`}>
            {m.kind === "error" ? (
              <AlertCircle size={17} />
            ) : (
              <Check size={17} />
            )}
            <span>{m.text}</span>
            <button
              aria-label="Dismiss notification"
              onClick={() => setMessages((s) => s.filter((x) => x.id !== m.id))}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
      {action && (
        <Modal title={action.title} close={() => setAction(null)} busy={busy}>
          <form onSubmit={submit}>
            <div className="modal-body">
              <p className="muted">{action.description}</p>
              {action.fields?.map((f) => (
                <Field key={f.name} label={f.label} hint={f.hint}>
                  {f.options ? (
                    <Select
                      name={f.name}
                      defaultValue={f.value}
                      required={f.required !== false}
                    >
                      {f.options.map(([v, l]) => (
                        <option value={v} key={v}>
                          {l}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <input
                      name={f.name}
                      type={f.type || "text"}
                      defaultValue={f.value}
                      min={f.min}
                      max={f.max}
                      required={f.required !== false}
                      autoComplete={
                        f.type === "password" ? "new-password" : "off"
                      }
                    />
                  )}
                </Field>
              ))}
              <ErrorBox error={error} />
            </div>
            <div className="modal-footer">
              <Button onClick={() => setAction(null)} disabled={busy}>
                Cancel
              </Button>
              <Button
                type="submit"
                busy={busy}
                kind={action.danger ? "danger" : "primary"}
              >
                {action.submit || "Save"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </UIContext.Provider>
  );
}
export function Menu({
  label = "More actions",
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const unlock = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node))
        menu.current?.removeAttribute("open");
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menu.current?.open) {
        menu.current.removeAttribute("open");
        menu.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      unlock.current?.();
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return (
    <details
      className="menu"
      ref={menu}
      onToggle={() => {
        if (!menu.current?.open) { unlock.current?.(); unlock.current = undefined; return; }
        unlock.current ||= lockPageScroll();
        const items = menu.current.querySelector<HTMLElement>(".menu-items");
        if (items) {
          items.style.transform = "";
          const bounds = items.getBoundingClientRect();
          const offset =
            Math.max(8 - bounds.left, 0) +
            Math.min(innerWidth - 8 - bounds.right, 0);
          items.style.transform = `translateX(${offset}px)`;
        }
      }}
    >
      <summary aria-label={label} title={label}>
        •••
      </summary>
      <div
        className="menu-items"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button,a"))
            e.currentTarget.parentElement?.removeAttribute("open");
        }}
      >
        {children}
      </div>
    </details>
  );
}
export function ArrowLink({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <Button onClick={onClick}>
      {children}
      <ChevronRight size={15} />
    </Button>
  );
}
