import Link from "next/link";
import { Mascot } from "./mascot";

export function Wordmark({
  className,
  onClick,
}: {
  className?: string;
  onClick?: () => void;
}) {
  return (
    <Link href="/" className={`wordmark ${className ?? ""}`} aria-label="Beamling home" onClick={onClick}>
      <span className="wordmark-mark" aria-hidden="true">
        <Mascot label="" style={{ width: 26 }} />
      </span>
      <span>Beamling</span>
    </Link>
  );
}
