import Link from "next/link";
import { APP_GROUND } from "@/components/site/iso";
import { Sea } from "@/components/site/sea";
import { Mascot } from "@/components/mascot";

export default function NotFound() {
  return (
    <main className="notfound">
      <div>
        <h1>Nothing is lit here</h1>
        <p>The page you are looking for does not exist, or it moved.</p>
        <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 22 }}>
          <Link href="/" className="btn btn-primary">
            Home
          </Link>
        </div>
        <div className="mascot" aria-hidden="true">
          <Mascot expression="confused" label="" style={{ width: 130 }} />
        </div>
      </div>
      <Sea className="onboard-sea" sky={APP_GROUND} />
    </main>
  );
}
