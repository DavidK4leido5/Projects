import { clsx } from "clsx";
import { AlertTriangle, Check, RefreshCw, X } from "lucide-react";
import type { SupabaseConfigIssue } from "../lib/supabase";
import { Brand } from "./Brand";

const ENV_SNIPPET = `VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_API_URL=http://localhost:8080`;

const REQUIRED_KEYS = ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"];

export function SetupScreen({ issue }: { issue: SupabaseConfigIssue }) {
  return (
    <div className="setup-screen">
      <div className="setup-card">
        <Brand />

        <div className="setup-card__head">
          <p className="eyebrow">Setup required</p>
          <h1>Taskflow needs its Supabase keys.</h1>
          <p className="setup-lede">
            The app checks for configuration at build time, so nothing crashes and no placeholder
            data appears. Add the two variables below to <code>apps/taskflow/.env.local</code>,
            restart the dev server, then reload this page.
          </p>
        </div>

        {issue.invalid ? (
          <div className="banner banner--error" role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>The Supabase client could not start: {issue.invalid}</span>
          </div>
        ) : null}

        <ul className="setup-keys" aria-label="Required environment variables">
          {REQUIRED_KEYS.map((name) => {
            const isMissing = issue.missing.includes(name);
            return (
              <li key={name}>
                <span
                  className={clsx("setup-key__icon", isMissing ? "is-missing" : "is-ok")}
                  aria-hidden="true"
                >
                  {isMissing ? <X size={14} /> : <Check size={14} />}
                </span>
                <code className="setup-key__name">{name}</code>
                <span className="setup-key__state">{isMissing ? "Missing" : "Present"}</span>
              </li>
            );
          })}
        </ul>

        <pre className="setup-code">
          <code>{ENV_SNIPPET}</code>
        </pre>

        <div className="setup-notes">
          <p>
            Vite only exposes variables prefixed with <code>VITE_</code> to the browser. The anon
            key is safe to ship; row-level security protects the data on the server.
          </p>
          <p>
            The Go API defaults to <code>http://localhost:8080</code>. Set <code>VITE_API_URL</code>{" "}
            to point elsewhere.
          </p>
        </div>

        <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
          <RefreshCw size={15} aria-hidden="true" />
          Reload page
        </button>
      </div>
    </div>
  );
}
