type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let installEvent: InstallEvent | null = null;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault(); installEvent = event as InstallEvent;
  window.dispatchEvent(new Event("pwa-install-ready"));
});
window.addEventListener("appinstalled", () => { installEvent = null; });
export const isStandalone = () => matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
export const canInstall = () => Boolean(installEvent);
export async function installApp() {
  if (!installEvent) return false;
  const event = installEvent; installEvent = null;
  await event.prompt();
  return (await event.userChoice).outcome === "accepted";
}
