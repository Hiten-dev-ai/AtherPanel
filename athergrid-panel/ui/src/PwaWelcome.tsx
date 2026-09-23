import { useEffect, useState } from "react";
import { Download, Smartphone, Monitor } from "lucide-react";
import { Button, useUI } from "./ui";
import { canInstall, installApp } from "./pwa";
import { Notifications } from "./Notifications";

export default function PwaWelcome({ continueInBrowser }: { continueInBrowser: () => void }) {
  const [ready, setReady] = useState(canInstall()), [busy, setBusy] = useState(false);
  const { toast } = useUI();
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  useEffect(() => {
    const update = () => setReady(canInstall());
    window.addEventListener("pwa-install-ready", update);
    window.addEventListener("appinstalled", continueInBrowser);
    return () => { window.removeEventListener("pwa-install-ready", update); window.removeEventListener("appinstalled", continueInBrowser); };
  }, [continueInBrowser]);
  return <main className="pwa-welcome">
    <section className="pwa-card">
      <img src="/icons/athergrid.svg" width="64" height="64" alt="AtherPanel" />
      <div className="pwa-devices"><Smartphone size={20} /><Monitor size={24} /></div>
      <h1>Your server, one tap away</h1>
      <p>Install AtherPanel for a dedicated workspace and server alerts, even when the panel is closed.</p>
      {ready ? <Button kind="primary" busy={busy} onClick={async () => {
        setBusy(true);
        try { if (await installApp()) toast("Installed. Open AtherPanel from your apps."); }
        catch { toast("Use your browser menu to install AtherPanel.", "error"); }
        finally { setReady(canInstall()); setBusy(false); }
      }}><Download size={18} />Install AtherPanel</Button> : <div className="install-instructions">
        {ios ? <>Tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Open AtherPanel from its new icon.</> : <>Open your browser menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>. On desktop, you can also use the install icon in the address bar. If unavailable, use a browser that supports app installation.</>}
      </div>}
      <Notifications />
      <Button kind="quiet" onClick={continueInBrowser}>Continue in browser</Button>
    </section>
  </main>;
}
