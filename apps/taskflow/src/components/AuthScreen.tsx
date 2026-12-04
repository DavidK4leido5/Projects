import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AlertCircle,
  ArrowRight,
  BellRing,
  Loader2,
  LockKeyhole,
  Mail,
  MailCheck,
  Radio,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Brand } from "./Brand";

type AuthMode = "signin" | "signup";

interface AuthScreenProps {
  client: SupabaseClient;
}

export function AuthScreen({ client }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isSigningIn = mode === "signin";

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError(null);
    setNotice(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending) {
      return;
    }

    setPending(true);
    setError(null);
    setNotice(null);

    try {
      if (isSigningIn) {
        const { error: authError } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (authError) {
          throw authError;
        }
      } else {
        const { data, error: authError } = await client.auth.signUp({
          email: email.trim(),
          password,
        });

        if (authError) {
          throw authError;
        }

        if (!data.session) {
          setNotice("Account created. Confirm the email we sent, then sign in here.");
        }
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
    <div className="auth-screen">
      <aside className="auth-aside">
        <Brand size="lg" />

        <div className="auth-aside__body">
          <p className="eyebrow">Event-driven task flow</p>
          <h1>Work that moves without a refresh.</h1>
          <p className="auth-aside__lede">
            Taskflow listens to Postgres change events and keeps every open board honest. Sign in to
            pick up exactly where you left off.
          </p>

          <ul className="auth-points">
            <li>
              <span className="auth-points__icon" aria-hidden="true">
                <Radio size={16} />
              </span>
              <span>
                <strong>Realtime board.</strong> Writes fan out to every signed-in session through
                Supabase Realtime.
              </span>
            </li>
            <li>
              <span className="auth-points__icon" aria-hidden="true">
                <BellRing size={16} />
              </span>
              <span>
                <strong>Notifications that keep up.</strong> Task and notification events refresh
                the bell on their own.
              </span>
            </li>
            <li>
              <span className="auth-points__icon" aria-hidden="true">
                <ShieldCheck size={16} />
              </span>
              <span>
                <strong>Scoped by default.</strong> Row-level security keeps the board signed-in
                only and notifications tied to your account.
              </span>
            </li>
          </ul>
        </div>

        <p className="auth-aside__foot">Go API · Supabase Auth · Supabase Realtime</p>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-card__head">
            <p className="eyebrow">{isSigningIn ? "Welcome back" : "Create account"}</p>
            <h2>{isSigningIn ? "Sign in to Taskflow" : "Start a calm board"}</h2>
            <p>
              {isSigningIn
                ? "Use the email and password tied to your Supabase account."
                : "Email and password are all you need. Your session persists in this browser."}
            </p>
          </div>

          <div className="auth-toggle" role="group" aria-label="Authentication mode">
            <button type="button" aria-pressed={isSigningIn} onClick={() => switchMode("signin")}>
              Sign in
            </button>
            <button type="button" aria-pressed={!isSigningIn} onClick={() => switchMode("signup")}>
              Create account
            </button>
          </div>

          {error ? (
            <div className="banner banner--error" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          {notice ? (
            <div className="banner banner--success" role="status">
              <MailCheck size={16} aria-hidden="true" />
              <span>{notice}</span>
            </div>
          ) : null}

          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="form-field">
              <label htmlFor="auth-email">Email</label>
              <div className="input-wrap">
                <Mail size={15} aria-hidden="true" />
                <input
                  id="auth-email"
                  className="input"
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={pending}
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="auth-password">Password</label>
              <div className="input-wrap">
                <LockKeyhole size={15} aria-hidden="true" />
                <input
                  id="auth-password"
                  className="input"
                  type="password"
                  name="password"
                  autoComplete={isSigningIn ? "current-password" : "new-password"}
                  required
                  minLength={6}
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={pending}
                />
              </div>
              <p className="field-hint">At least 6 characters.</p>
            </div>

            <button type="submit" className="btn btn--primary btn--full" disabled={pending}>
              {pending ? (
                <Loader2 className="spin" size={16} aria-hidden="true" />
              ) : (
                <ArrowRight size={16} aria-hidden="true" />
              )}
              {pending
                ? isSigningIn
                  ? "Signing in…"
                  : "Creating account…"
                : isSigningIn
                  ? "Sign in"
                  : "Create account"}
            </button>
          </form>

          <p className="auth-card__switch">
            {isSigningIn ? "No account yet?" : "Already have one?"}{" "}
            <button type="button" onClick={() => switchMode(isSigningIn ? "signup" : "signin")}>
              {isSigningIn ? "Create one" : "Sign in"}
            </button>
          </p>

          <p className="auth-card__foot">
            Sign-in trouble? Confirm that email and password auth is enabled for the Supabase
            project.
          </p>
        </div>
      </main>
    </div>
  );
}
