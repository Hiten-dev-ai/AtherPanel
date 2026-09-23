import { Notifications as DeviceNotifications } from "../Notifications";
import AISettings from "./AISettings";
import EmailSettings from "./EmailSettings";
import UploadSettings from "./UploadSettings";
// Navigation geometry and category/detail flow adapted from DealFlow360-Team-711.
import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronRight,
  LockKeyhole,
  Monitor,
  Moon,
  Upload,
  Palette,
  Save,
  SlidersHorizontal,
  Sun,
  UserRound,
  Users,
} from "lucide-react";
import { api, mutate, useResource } from "../api";
import type { Preferences, User } from "../types";
import {
  Button,
  Card,
  ErrorBox,
  Field,
  Loading,
  Menu,
  SearchInput,
  Toggle,
  useUI,
} from "../ui";
import { useDirty } from "./Files";
const groups = [
  {
    name: "Personal",
    items: [
      ["profile", "Profile", "Account and identity", UserRound],
      ["security", "Security", "Password and sign-in", LockKeyhole],
      ["notifications", "Notifications", "Server alerts", Bell],
    ],
  },
  {
    name: "Personalise",
    items: [
      ["appearance", "Appearance", "Theme and accent colour", Palette],
      [
        "preferences",
        "Preferences",
        "Console and accessibility",
        SlidersHorizontal,
      ],
    ],
  },
  {
    name: "Workspace",
    items: [
      ["users", "Users", "Manage panel access", Users],
      ["email", "Email delivery", "SMTP and password recovery", Bell],
      ["ai", "AI diagnosis", "Gemini and crash reports", SlidersHorizontal],
      ["uploads", "Uploads", "File and ZIP size limits", Upload],
    ],
  },
] as const;
export default function Settings({
  user,
  update,
  category,
  go,
  back,
}: {
  user: User;
  update: (u: User) => void;
  category?: string;
  go: (r: string) => void;
  back: () => void;
}) {
  const selected = category || "profile",
    label =
      groups.flatMap((g) => [...g.items]).find((i) => i[0] === selected)?.[1] ||
      "Profile";
  return (
    <div className={`settings-page ${category ? "detail-open" : ""}`}>
      <div className="settings-mobile-header">
        <Button
          kind="quiet"
          onClick={() => (category ? go("settings") : back())}
        >
          <ArrowLeft size={16} />
          Back
        </Button>
        <span>
          Settings
          {category && (
            <>
              <ChevronRight size={14} />
              <strong>{label}</strong>
            </>
          )}
        </span>
      </div>
      <div className="settings-layout">
        <aside className="settings-navigation" aria-label="Settings categories">
          <div className="settings-nav-heading">
            <Button kind="quiet" onClick={back}>
              <ArrowLeft size={16} />
              Back to workspace
            </Button>
          </div>
          <div className="settings-category-list">
            {groups.map(
              (group) =>
                (group.name !== "Workspace" || user.role === "Admin") && (
                  <section className="settings-category-group" key={group.name}>
                    <p>{group.name}</p>
                    <div>
                      {group.items.map(([id, label, detail, Icon]) => (
                        <button
                          type="button"
                          key={id}
                          className={selected === id ? "active" : ""}
                          onClick={() => go(`settings/${id}`)}
                          aria-current={category === id ? "page" : undefined}
                        >
                          <span>
                            <Icon size={18} />
                          </span>
                          <span>
                            <strong>{label}</strong>
                            <small>{detail}</small>
                          </span>
                          <ChevronRight size={15} />
                        </button>
                      ))}
                    </div>
                  </section>
                ),
            )}
          </div>
        </aside>
        <section
          className="settings-content"
          aria-label={`${label} settings`}
          key={selected}
        >
          <div className="settings-panel">
            <div className="settings-heading">
              <span className="eyebrow">Your workspace</span>
              <h1>{label}</h1>
            </div>
            {selected === "appearance" ? (
              <Appearance user={user} update={update} />
            ) : selected === "preferences" ? (
              <PreferencesPanel user={user} update={update} />
            ) : selected === "security" ? (
              <Profile user={user} update={update} security />
            ) : selected === "notifications" ? (
              <Notifications />
            ) : selected === "ai" && user.role === "Admin" ? (
              <AISettings />
            ) : selected === "uploads" && user.role === "Admin" ? (
              <UploadSettings />
            ) : selected === "email" && user.role === "Admin" ? (
              <EmailSettings />
            ) : selected === "users" && user.role === "Admin" ? (
              <UserList current={user} update={update} />
            ) : (
              <Profile user={user} update={update} />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
function Profile({
  user,
  update,
  security = false,
}: {
  user: User;
  update: (u: User) => void;
  security?: boolean;
}) {
  const [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const { toast } = useUI();
  useDirty(dirty);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      values = Object.fromEntries(new FormData(form));
    if (security && values.password !== values.confirm) {
      setError("The new passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { confirm, ...body } = values;
      const result = await mutate<{ user: User }>(
        "/api/account",
        body,
        "PATCH",
      );
      update(result.user);
      setDirty(false);
      if (security) form.reset();
      toast(security ? "Password updated." : "Profile saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={save}
      onChange={() => setDirty(true)}
      className="settings-card"
    >
      {!security ? (
        <>
          <div className="profile-summary">
            <span className="profile-avatar large">
              {user.displayName.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <strong>{user.displayName}</strong>
              <span>{user.role} · Athergrid</span>
            </div>
          </div>
          <div className="settings-field-grid">
            <Field label="Display name">
              <input
                name="displayName"
                defaultValue={user.displayName}
                required
                maxLength={80}
              />
            </Field>
            <Field label="Username">
              <input
                name="username"
                defaultValue={user.username}
                required
                pattern="[a-zA-Z0-9_.\-]{3,40}"
              />
            </Field>
            <Field label="Email">
              <input
                name="email"
                type="email"
                defaultValue={user.email}
                maxLength={254}
              />
            </Field>
          </div>
        </>
      ) : (
        <div className="settings-field-grid security-fields">
          <Field label="Current password">
            <input
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
            />
          </Field>
          <Field label="New password" hint="Use at least 12 characters.">
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={200}
              required
            />
          </Field>
          <Field label="Confirm new password">
            <input
              name="confirm"
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
            />
          </Field>
        </div>
      )}
      <ErrorBox error={error} />
      <div className="settings-save">
        <Button type="submit" kind="primary" disabled={!dirty} busy={busy}>
          <Save size={15} />
          Save changes
        </Button>
        {dirty && <small className="muted">Unsaved changes</small>}
      </div>
    </form>
  );
}
function usePreferences(user: User, update: (u: User) => void) {
  const [busy, setBusy] = useState(false);
  const { toast } = useUI();
  async function change(patch: Partial<Preferences>) {
    setBusy(true);
    try {
      const next = await mutate<{ user: User }>(
        "/api/account",
        { preferences: { ...user.preferences, ...patch } },
        "PATCH",
      );
      update(next.user);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  return { busy, change };
}
function Appearance({
  user,
  update,
}: {
  user: User;
  update: (u: User) => void;
}) {
  const { busy, change } = usePreferences(user, update),
    p = user.preferences;
  return (
    <div className="settings-card">
      <div className="setting-group">
        <h3>Accent colour</h3>
        <div className="accent-grid">
          {(["blue", "green", "amber", "violet"] as const).map((accent) => (
            <button
              key={accent}
              className={p.accent === accent ? "active" : ""}
              onClick={() => change({ accent })}
              disabled={busy}
              aria-pressed={p.accent === accent}
            >
              <span className={`accent-swatch ${accent}`} />
              <strong>{accent[0].toUpperCase() + accent.slice(1)}</strong>
              {p.accent === accent && <Check size={16} />}
            </button>
          ))}
        </div>
      </div>
      <div className="setting-group">
        <h3>Theme</h3>
        <div className="choice-grid">
          {(
            [
              ["dark", "Dark mode", Moon],
              ["light", "Light mode", Sun],
              ["system", "System", Monitor],
            ] as const
          ).map(([theme, label, Icon]) => (
            <button
              key={theme}
              className={p.theme === theme ? "active" : ""}
              disabled={busy}
              onClick={() => change({ theme })}
              aria-pressed={p.theme === theme}
            >
              <Icon size={19} />
              <strong>{label}</strong>
              {p.theme === theme && <Check size={16} />}
            </button>
          ))}
        </div>
      </div>
      <div className="setting-group">
        <h3>Density</h3>
        <div className="choice-grid two">
          {(["compact", "comfortable"] as const).map((density) => (
            <button
              key={density}
              disabled={busy}
              className={p.density === density ? "active" : ""}
              aria-pressed={p.density === density}
              onClick={() => change({ density })}
            >
              <strong>
                {density === "compact" ? "Compact" : "Comfortable"}
              </strong>
              {p.density === density && <Check size={16} />}
            </button>
          ))}
        </div>
        <small className="muted">Appearance is saved to your account.</small>
      </div>
    </div>
  );
}
function PreferencesPanel({
  user,
  update,
}: {
  user: User;
  update: (u: User) => void;
}) {
  const { busy, change } = usePreferences(user, update);
  return (
    <div className="settings-card">
      <Field
        label="Remember me: inactivity timeout (days)"
        hint="0 keeps remembered sessions active without a panel timeout. A positive number signs out after that many inactive days. Changes apply to your remembered sessions."
      >
        <input
          type="number"
          min={0}
          max={3650}
          defaultValue={user.preferences.sessionTimeoutDays ?? 0}
          onBlur={(e) => {
            const value = Number(e.target.value);
            if (
              Number.isInteger(value) &&
              value >= 0 &&
              value <= 3650 &&
              value !== (user.preferences.sessionTimeoutDays ?? 0)
            )
              void change({ sessionTimeoutDays: value });
          }}
          disabled={busy}
        />
      </Field>
      <div className="setting-group">
        <h3>Console</h3>
        <Toggle
          label="Wrap long lines"
          detail="Keep console output within the screen."
          checked={user.preferences.consoleWrap}
          disabled={busy}
          onChange={(consoleWrap) => change({ consoleWrap })}
        />
      </div>
      <div className="setting-group">
        <h3>Accessibility</h3>
        <Toggle
          label="Reduce motion"
          detail="Use fewer transitions and animations."
          checked={user.preferences.reducedMotion}
          disabled={busy}
          onChange={(reducedMotion) => change({ reducedMotion })}
        />
      </div>
    </div>
  );
}
function Notifications() {
  return <div className="settings-card"><h3>Server alerts</h3><DeviceNotifications /></div>;
}

function UserList({
  current,
  update,
}: {
  current: User;
  update: (u: User) => void;
}) {
  const resource = useResource<{ users: User[] }>("/api/users"),
    [query, setQuery] = useState("");
  const { act } = useUI();
  function edit(user?: User) {
    act({
      title: user ? "Edit user" : "Create user",
      description:
        "Panel users have administrator access to server operations.",
      fields: [
        { name: "username", label: "Username", value: user?.username },
        {
          name: "displayName",
          label: "Display name",
          value: user?.displayName,
        },
        {
          name: "email",
          label: "Email",
          type: "email",
          value: user?.email,
          required: false,
        },
        {
          name: "password",
          label: user
            ? "New password (leave blank to keep current)"
            : "Password",
          type: "password",
          required: !user,
          hint: "At least 12 characters.",
        },
      ],
      onSubmit: async (v) => {
        const result = await mutate<{ user: User }>(
          user ? `/api/users/${user.id}` : "/api/users",
          v,
          user ? "PATCH" : "POST",
        );
        if (result.user.id === current.id) update(result.user);
        return result;
      },
      after: resource.reload,
    });
  }
  return (
    <div className="settings-card">
      <div className="toolbar">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search users…"
        />
        <Button kind="primary" onClick={() => edit()}>
          + Add user
        </Button>
      </div>
      <ErrorBox error={resource.error} retry={resource.reload} />
      {resource.loading ? (
        <Loading />
      ) : (
        <Card className="user-list">
          {resource.data?.users
            .filter((u) =>
              `${u.displayName} ${u.username}`
                .toLowerCase()
                .includes(query.toLowerCase()),
            )
            .map((u) => (
              <div key={u.id} className="user-row">
                <span className="profile-avatar">
                  {u.displayName.slice(0, 2).toUpperCase()}
                </span>
                <span>
                  <strong>
                    {u.displayName}
                    {u.id === current.id ? " (you)" : ""}
                  </strong>
                  <small>
                    @{u.username} · {u.active ? "Admin" : "Disabled"}
                  </small>
                </span>
                <Menu label={`Manage ${u.username}`}>
                  <button onClick={() => edit(u)}>Edit account</button>
                  {u.id !== current.id && (
                    <>
                      <button
                        onClick={() =>
                          act({
                            title: `${u.active ? "Disable" : "Enable"} ${u.username}?`,
                            description: u.active
                              ? "This account will lose access to the panel."
                              : "This account will regain administrator access.",
                            submit: u.active
                              ? "Disable account"
                              : "Enable account",
                            onSubmit: () =>
                              mutate(
                                `/api/users/${u.id}`,
                                { active: !u.active },
                                "PATCH",
                              ),
                            after: resource.reload,
                          })
                        }
                      >
                        {u.active ? "Disable" : "Enable"}
                      </button>
                      <button
                        className="danger-text"
                        onClick={() =>
                          act({
                            title: `Delete ${u.username}?`,
                            description:
                              "This permanently removes their panel account.",
                            submit: "Delete user",
                            danger: true,
                            onSubmit: () =>
                              mutate(`/api/users/${u.id}`, undefined, "DELETE"),
                            after: resource.reload,
                          })
                        }
                      >
                        Delete
                      </button>
                    </>
                  )}
                </Menu>
              </div>
            ))}
        </Card>
      )}
    </div>
  );
}
