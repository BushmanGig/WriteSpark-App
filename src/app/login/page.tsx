import { getAppMode, isSupabaseConfigured } from "@/lib/mode";
import { Card, SectionTitle } from "@/components/ui";
import { AuthForm } from "./AuthForm";

export default function LoginPage() {
  const configured = isSupabaseConfigured();
  const mode = getAppMode();
  return (
    <div className="mx-auto max-w-md space-y-4 pt-10">
      <Card>
        <SectionTitle>Sign in to AlphaCall CRM</SectionTitle>
        {!configured ? (
          <div className="space-y-2 p-4 text-[12px] text-dim">
            <p className="text-warn">Authentication is not configured on this deployment.</p>
            <p>
              Set <span className="num">NEXT_PUBLIC_SUPABASE_URL</span> and{" "}
              <span className="num">NEXT_PUBLIC_SUPABASE_ANON_KEY</span> (see .env.example), apply the
              database migrations, and redeploy. {mode === "demo" && "The demo remains fully browsable without an account."}
            </p>
          </div>
        ) : (
          <AuthForm />
        )}
      </Card>
      {mode === "demo" && (
        <p className="text-center text-[11px] text-dim">
          Demo mode is open — an account is only required once APP_MODE=live.
        </p>
      )}
    </div>
  );
}
