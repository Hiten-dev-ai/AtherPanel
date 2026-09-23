import { useState } from "react";
export default function PlayerFace({ name }: { name: string }) {
  const [failed, setFailed] = useState(false);
  return <span className="player-face" aria-hidden="true">{failed ? name.slice(0, 2).toUpperCase() : <img src={`https://mc-heads.net/avatar/${encodeURIComponent(name)}/40`} width="36" height="36" alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />}</span>;
}
