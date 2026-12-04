import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";

function callbackError(): string | null {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const query = new URLSearchParams(window.location.search);
  return (
    hash.get("error_description") ??
    query.get("error_description") ??
    hash.get("error") ??
    query.get("error")
  );
}

export function AuthCallback() {
  const [error, setError] = useState<string | null>(() => callbackError());

  useEffect(() => {
    if (error) return;
    let cancelled = false;
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (cancelled) return;
      if (sessionError) setError(sessionError.message);
      else if (data.session) {
        window.location.replace("/boards");
      } else {
        window.setTimeout(() => {
          if (!cancelled && !window.location.hash.includes("access_token")) {
            setError(
              "This confirmation link is invalid or has expired. Sign in or request a new link.",
            );
          }
        }, 2500);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [error]);

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted px-4">
      <div className="w-full max-w-[400px] rounded-xl border border-border/80 bg-card p-6 text-center shadow-sm">
        {error ? (
          <>
            <AlertCircle className="mx-auto mb-3 size-6 text-destructive" />
            <h1 className="text-[18px] font-semibold">Could not confirm email</h1>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{error}</p>
            <Button
              className="mt-4 h-9 w-full gap-1.5 text-[13px]"
              onClick={() => {
                window.location.href = "/boards";
              }}
            >
              Go to sign in
              <ArrowRight className="size-3.5" />
            </Button>
          </>
        ) : (
          <>
            <Loader2 className="mx-auto mb-3 size-6 animate-spin text-muted-foreground" />
            <h1 className="text-[18px] font-semibold">Confirming your email</h1>
            <p className="mt-1 text-[12px] text-muted-foreground">
              You will be redirected to your boards in a moment.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
