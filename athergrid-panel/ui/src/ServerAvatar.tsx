import { useState } from "react";

export const defaultServerIcon = "/icons/athergrid-192.png";

export default function ServerAvatar({ src, size = 64 }: { src?: string; size?: number }) {
  const [failed, setFailed] = useState<string>();
  return (
    <img
      className="server-avatar"
      src={src && src !== failed ? src : defaultServerIcon}
      width={size}
      height={size}
      alt="Server icon"
      loading="lazy"
      onError={() => setFailed(src)}
    />
  );
}
