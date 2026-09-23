import type { Server } from "./types";
export function capabilities(server?: Pick<Server, "software" | "flavor">) {
  const software = (server?.software || "paper").toLowerCase();
  const hybrid = [
      "arclight",
      "archlight",
      "mohist",
      "magma",
      "banner",
    ].includes(software),
    plugins =
      hybrid ||
      ["paper", "purpur", "folia", "spigot", "bukkit"].includes(software),
    mods =
      hybrid || ["fabric", "forge", "neoforge", "quilt"].includes(software);
  const loader = hybrid
    ? (server?.flavor || "neoforge").toLowerCase()
    : software;
  return {
    plugins,
    mods,
    hybrid,
    loaders: (type: string) =>
      type === "plugin"
        ? software === "folia"
          ? ["folia"]
          : ["paper", "purpur", "spigot", "bukkit"]
        : [loader],
  };
}
