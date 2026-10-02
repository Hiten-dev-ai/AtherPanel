export interface Preferences {
  sessionTimeoutDays?: number;
  theme: "dark" | "light" | "system";
  accent: "green" | "blue" | "amber" | "violet";
  density: "compact" | "comfortable";
  consoleWrap: boolean;
  reducedMotion: boolean;
}
export interface User {
  id: string;
  username: string;
  displayName: string;
  email: string;
  role: string;
  active: boolean;
  preferences: Preferences;
}
export interface Server {
  flavor?: string;
  id: string;
  name: string;
  domain: string;
  port: number;
  software: string;
  version: string;
  isOnline: boolean;
  isDefault: boolean;
  playerCount: number;
  maxPlayers: number;
  memory?: { used: number };
}
export interface Status {
  isOnline: boolean;
  host: string;
  port: number;
  status: string;
  memory: { total: number; used: number; free: number };
  processStats: { cpu: number; etimes: number; memPercent: number };
  server: Server;
  voiceChat: { enabled: boolean; port: number };
}
export interface FileItem {
  name: string;
  path?: string;
  isDirectory: boolean;
  sizeBytes: number;
  mtime: string;
  ext: string;
}
export interface FileList {
  currentPath: string;
  items: FileItem[];
  truncated?: boolean;
  skippedDirectories?: number;
}
export interface Hardware {
  cpuThreads: number;
  threads: number;
  totalMb: number;
  reserveMb: number;
  maxAllowedMb: number;
  currentMinMb: number;
  currentMaxMb: number;
  reservedByOthersMb: number;
}
export interface Players {
  online: string[];
  onlineCount: number;
  maxPlayers: number;
  whitelistEnabled: boolean;
  ops: { name: string; level: number }[];
  whitelist: string[];
  banned: { name: string; reason: string }[];
}
export interface Extension {
  projectId?: string;
  version?: string;
  name: string;
  filename: string;
  enabled: boolean;
  isEnabled: boolean;
  sizeMb: string;
  runtimeLabel?: string;
  runtimeNote?: string;
  modrinth?: { title: string; iconUrl?: string; version?: string };
}
export interface Project {
  slug?: string;
  project_id: string;
  title: string;
  description: string;
  icon_url?: string;
  downloads: number;
  author: string;
  categories: string[];
}
export interface ConfigField {
  key: string;
  label: string;
  type: string;
  description?: string;
  min?: number;
  max?: number;
  options?: (string | { value: string; label: string })[];
  default?: string | number | boolean;
}
export interface ConfigModule {
  id: string;
  name: string;
  description: string;
  exists: boolean;
  configFile: string;
  fields: ConfigField[];
  values: Record<string, string | number | boolean>;
}
export interface World {
  name: string;
  isActive: boolean;
  sizeMb: string;
  dimensions: { type: string; name: string; exists: boolean; sizeMb: string }[];
}
export interface Software {
  software: string;
  version: string;
  currentBuild: number;
  latestBuild: number;
  updateAvailable: boolean;
  javaVersion: string;
  jvmArgs: string;
  recentBuilds: { build: number; time: string; summary: string }[];
}
export interface Core {
  id: string;
  name: string;
  tagline: string;
  current: boolean;
  defaultVersions: string[];
}
