import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import type { Preferences } from "./types";
import { Button } from "./ui";

export default function ThemeButton({ onClick, preference, className = "" }: {
  onClick: () => void;
  preference: Preferences["theme"];
  className?: string;
}) {
  const [systemLight, setSystemLight] = useState(() => matchMedia("(prefers-color-scheme: light)").matches);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: light)");
    const changed = () => setSystemLight(media.matches);
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);
  const light = preference === "light" || (preference === "system" && systemLight);
  const label = light ? "Dark" : "Light";
  return (
    <Button
      className={`theme-toggle ${className}`}
      aria-label={`Switch to ${label.toLowerCase()} theme`}
      title={`Switch to ${label.toLowerCase()} theme`}
      onClick={onClick}
    >
      {light ? <Moon size={18} /> : <Sun size={18} />}
    </Button>
  );
}
