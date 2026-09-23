import { useState } from "react";
import { mutate, useResource } from "../api";
import { Button, ErrorBox, Field, Loading, Toggle, useUI } from "../ui";

type Policy = { limitFiles: boolean; fileMb: number; limitZips: boolean; zipGb: number };

export default function UploadSettings() {
  const resource = useResource<Policy>("/api/v2/upload-settings");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const { toast } = useUI();
  const value = resource.data;
  const change = (patch: Partial<Policy>) => value && resource.setData({ ...value, ...patch });
  async function save() {
    if (!value) return;
    setBusy(true); setError("");
    try {
      await mutate("/api/v2/upload-settings", value, "PATCH");
      toast("Upload settings saved.");
      await resource.reload();
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }
  return <>
    <ErrorBox error={error || resource.error} retry={resource.reload} />
    {!value ? <Loading /> : <div className="settings-card upload-settings">
      <Toggle label="Limit file uploads" detail="Applies to each file, including files in an uploaded folder." checked={value.limitFiles} onChange={(limitFiles) => change({ limitFiles })} />
      <Field label="Maximum file size (MB)" hint={value.limitFiles ? "Uploads above this size are rejected." : "Panel limit is off; available disk and proxy limits still apply."}>
        <input type="number" min={1} max={51200} value={value.fileMb} disabled={!value.limitFiles} onChange={(e) => change({ fileMb: Number(e.target.value) })} />
      </Field>
      <Toggle label="Limit server ZIP uploads" detail="Applies to the compressed archive before import." checked={value.limitZips} onChange={(limitZips) => change({ limitZips })} />
      <Field label="Maximum server ZIP size (GB)" hint={value.limitZips ? "A ZIP above this size is rejected." : "Panel upload limit is off. ZIP extraction still has a 32 GB safety limit."}>
        <input type="number" min={1} max={50} value={value.zipGb} disabled={!value.limitZips} onChange={(e) => change({ zipGb: Number(e.target.value) })} />
      </Field>
      <div className="settings-actions"><Button kind="primary" busy={busy} onClick={() => void save()}>Save upload settings</Button></div>
    </div>}
  </>;
}
