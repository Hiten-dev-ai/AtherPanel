import { useState, type FormEvent } from "react";
import { mutate, useResource } from "../api";
import { Button, ErrorBox, Field, Loading, Toggle, useUI } from "../ui";
import { Select } from "../Select";
type Config = {
  enabled: boolean;
  automatic: boolean;
  model: string;
  dailyLimit: number;
  hasKey: boolean;
  usedToday: number;
  models: string[];
};
export default function AISettings() {
  const r = useResource<Config>("/api/v2/ai-settings"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const { run, toast } = useUI();
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      await mutate(
        "/api/v2/ai-settings",
        {
          ...v,
          enabled: r.data!.enabled,
          automatic: r.data!.automatic,
          dailyLimit: Number(v.dailyLimit),
        },
        "PATCH",
      );
      toast("AI diagnosis settings saved.");
      (e.target as HTMLFormElement).querySelector<HTMLInputElement>(
        "[name=apiKey]",
      )!.value = "";
      await r.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <ErrorBox error={error || r.error} />
      {!r.data ? (
        <Loading />
      ) : (
        <form className="settings-card" onSubmit={save}>
          <Toggle
            label="Gemini diagnosis"
            detail="Analyze server incidents using your Gemini API account."
            checked={r.data.enabled}
            onChange={(enabled) => r.setData({ ...r.data!, enabled })}
          />
          <Toggle
            label="Automatically diagnose crashes"
            detail="One saved diagnosis per crash; routine errors can be analyzed on demand."
            checked={r.data.automatic}
            onChange={(automatic) => r.setData({ ...r.data!, automatic })}
          />
          <div className="settings-field-grid">
            <Field
              label="Gemini API key"
              hint={
                r.data.hasKey
                  ? "Key saved on the server. Leave blank to keep it."
                  : "The key is encrypted on the VPS and never sent to the browser."
              }
            >
              <input
                name="apiKey"
                type="password"
                autoComplete="new-password"
                placeholder={
                  r.data.hasKey ? "Saved key" : "Paste your Gemini API key"
                }
              />
            </Field>
            <Field label="Model">
              <Select name="model" defaultValue={r.data.model}>
                {r.data.models.map((model) => (
                  <option key={model} value={model}>
                    {model
                      .replace("gemini-", "Gemini ")
                      .replace("flash-lite", "Flash-Lite")}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Maximum diagnoses per day"
              hint={`${r.data.usedToday} requests used today. This is the panel's limit; Google also applies its own quota.`}
            >
              <input
                name="dailyLimit"
                type="number"
                min={1}
                max={50}
                defaultValue={r.data.dailyLimit}
                required
              />
            </Field>
          </div>
          <p className="muted">
            Only a bounded incident excerpt is sent to Google, with detected
            credentials, IP addresses and chat removed. Diagnoses are cached.
            Rate limits pause requests; no paid fallback is used.
          </p>
          <div className="settings-actions">
            <Button
              busy={busy}
              onClick={async () => {
                setBusy(true);
                await run(
                  () => mutate("/api/v2/ai-settings/verify"),
                  "Gemini key and model verified.",
                );
                setBusy(false);
              }}
            >
              Verify saved key
            </Button>
            <Button type="submit" kind="primary" busy={busy}>
              Save settings
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
