import { useState, type FormEvent } from "react";
import { AlertCircle, ArrowRight, Loader2, LockKeyhole, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";

type Mode = "signin" | "signup";

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const signingIn = mode === "signin";

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      if (signingIn) {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (authError) throw authError;
      } else {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin + "/auth/callback",
          },
        });
        if (authError) throw authError;
        if (!data.session) setNotice("Account created. Confirm your email, then sign in.");
      }
    } catch (authError) {
      setError(
        authError instanceof Error && authError.message
          ? authError.message
          : "Authentication failed. Try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-6 flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-foreground text-[12px] font-semibold text-background">
            T
          </span>
          <div>
            <p className="text-[14px] font-semibold leading-tight">Taskflow</p>
            <p className="text-[11px] text-muted-foreground">Northstar Studio</p>
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-card p-6 shadow-sm">
          <h1 className="text-[20px] font-semibold tracking-tight">
            {signingIn ? "Sign in to Taskflow" : "Create your account"}
          </h1>
          <p className="mt-1 mb-5 text-[12px] text-muted-foreground">
            {signingIn
              ? "Use the email and password tied to your Supabase account."
              : "Email and password are all you need."}
          </p>

          <div className="mb-4 grid grid-cols-2 rounded-lg bg-muted p-1 text-[12px]">
            {(["signin", "signup"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => switchMode(value)}
                aria-pressed={mode === value}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                  mode === value ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                }`}
              >
                {value === "signin" ? "Sign in" : "Create account"}
              </button>
            ))}
          </div>

          {error ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              {error}
            </div>
          ) : null}
          {notice ? (
            <div
              role="status"
              className="mb-4 rounded-lg bg-emerald-500/10 px-3 py-2 text-[12px] text-emerald-700 dark:text-emerald-300"
            >
              {notice}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="auth-email">Email</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={pending}
                  className="h-9 pl-8 text-[13px]"
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="auth-password">Password</Label>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="auth-password"
                  type="password"
                  autoComplete={signingIn ? "current-password" : "new-password"}
                  required
                  minLength={6}
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={pending}
                  className="h-9 pl-8 text-[13px]"
                />
              </div>
            </div>
            <Button type="submit" disabled={pending} className="h-9 w-full gap-1.5 text-[13px]">
              {pending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <ArrowRight className="size-3.5" />
              )}
              {pending ? "Signing in…" : signingIn ? "Sign in" : "Create account"}
            </Button>
          </form>

          <p className="mt-4 text-center text-[11px] text-muted-foreground">
            {signingIn ? "No account yet?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => switchMode(signingIn ? "signup" : "signin")}
              className="font-medium text-foreground underline-offset-2 hover:underline"
            >
              {signingIn ? "Create one" : "Sign in"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
