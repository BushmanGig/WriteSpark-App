import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { currentStatus } from "@/components/ModeStatus";

export const dynamic = "force-dynamic";

export default function StatusPage() {
  const { status, detail } = currentStatus();
  return (
    <LegalPage title="Service status" updated="live">
      <p>
        Current application status:{" "}
        <span className={`font-bold ${status === "offline" ? "text-danger" : status === "degraded" ? "text-warn" : "text-signal"}`}>
          {status.toUpperCase()}
        </span>
      </p>
      <p>{detail}</p>
      <p>
        Full component detail — database, worker, queue depth, per-provider latency and failures — is on{" "}
        <Link href="/settings/system-health" className="text-accent hover:underline">Settings → System health</Link>.
      </p>
    </LegalPage>
  );
}
