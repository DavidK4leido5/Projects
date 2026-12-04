import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { AuthScreen } from "./components/AuthScreen";
import { Brand } from "./components/Brand";
import { Dashboard } from "./components/Dashboard";
import { SetupScreen } from "./components/SetupScreen";
import { supabase, supabaseConfigIssue } from "./lib/supabase";

export default function App() {
  if (!supabase) {
    return (
      <SetupScreen
        issue={supabaseConfigIssue ?? { missing: [], invalid: "Unknown configuration problem." }}
      />
    );
  }

  return <TaskflowApp client={supabase} />;
}

function TaskflowApp({ client }: { client: SupabaseClient }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    client.auth
      .getSession()
      .then(({ data }) => {
        if (!active) {
          return;
        }

        setSession(data.session);
        setReady(true);
      })
      .catch(() => {
        if (active) {
          setReady(true);
        }
      });

    const { data } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setReady(true);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  async function handleSignOut() {
    const { error } = await client.auth.signOut();

    if (error) {
      throw error;
    }
  }

  if (!ready) {
    return <Splash />;
  }

  if (!session) {
    return <AuthScreen client={client} />;
  }

  return <Dashboard client={client} session={session} onSignOut={handleSignOut} />;
}

function Splash() {
  return (
    <div className="splash" role="status" aria-live="polite">
      <Brand subtitle={false} />
      <span className="splash__loader">
        <Loader2 className="spin" size={16} aria-hidden="true" />
        Preparing your board…
      </span>
    </div>
  );
}
