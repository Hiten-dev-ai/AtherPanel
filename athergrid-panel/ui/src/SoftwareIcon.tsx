import { Package } from "lucide-react";

export default function SoftwareIcon({ software, size = 42 }: { software: string; size?: number }) {
  const engine = software.toLowerCase();
  return ["paper", "folia"].includes(engine) ? (
    <img className="software-icon" src={`/icons/software/${engine}.svg`} width={size} height={size} alt="" />
  ) : <Package className="software-icon" width={size} height={size} aria-hidden="true" />;
}
