import { useState, type FormEvent } from "react";
import { mutate, useResource } from "../api";
import { Button, ErrorBox, Field, Loading, useUI } from "../ui";
import { Select } from "../Select";
import { useDirty } from "./Files";
type Email = {
  smtpHost: string;
  smtpPort: number;
  smtpUsername: string;
  smtpHasPassword: boolean;
  smtpSecure: boolean;
  mailFrom: string;
};
export default function EmailSettings() {
  const r = useResource<Email>("/api/v2/email-settings"),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [error, setError] = useState("");
  const { toast, run } = useUI();
  useDirty(dirty);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      await mutate(
        "/api/v2/email-settings",
        {
          ...v,
          smtpPort: Number(v.smtpPort),
          smtpSecure: v.smtpSecure === "true",
        },
        "PATCH",
      );
      setDirty(false);
      toast("Email delivery settings saved.");
      await r.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <ErrorBox error={r.error || error} />
      {!r.data ? (
        <Loading />
      ) : (
        <form
          className="settings-card"
          onSubmit={save}
          onChange={() => setDirty(true)}
        >
          <p className="muted">
            Send password reset links from your own SMTP account. Users need an
            email address saved in their profile.
          </p>
          <div className="settings-field-grid">
            <Field label="SMTP host">
              <input
                name="smtpHost"
                defaultValue={r.data.smtpHost}
                placeholder="smtp.example.com"
                required
              />
            </Field>
            <Field label="Port">
              <input
                name="smtpPort"
                type="number"
                min={1}
                max={65535}
                defaultValue={r.data.smtpPort}
                required
              />
            </Field>
            <Field label="Encryption">
              <Select
                name="smtpSecure"
                defaultValue={String(r.data.smtpSecure)}
                onChange={() => setDirty(true)}
              >
                <option value="false">STARTTLS (usually 587)</option>
                <option value="true">TLS (usually 465)</option>
              </Select>
            </Field>
            <Field label="Username">
              <input
                name="smtpUsername"
                defaultValue={r.data.smtpUsername}
                autoComplete="off"
              />
            </Field>
            <Field
              label="SMTP password"
              hint={
                r.data.smtpHasPassword
                  ? "Password saved. Leave blank to keep it."
                  : "Use your provider’s app password if required."
              }
            >
              <input
                name="smtpPassword"
                type="password"
                autoComplete="new-password"
                maxLength={512}
              />
            </Field>
            <Field label="Sender email">
              <input
                name="mailFrom"
                defaultValue={r.data.mailFrom}
                placeholder="AtherPanel <panel@example.com>"
                required
              />
            </Field>
          </div>
          <div className="settings-actions">
            <Button
              disabled={dirty}
              busy={busy}
              onClick={async () => {
                setBusy(true);
                await run(
                  () => mutate("/api/v2/email-settings/verify"),
                  "SMTP connection verified.",
                );
                setBusy(false);
              }}
            >
              Verify connection
            </Button>
            <Button kind="primary" type="submit" busy={busy}>
              Save settings
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
