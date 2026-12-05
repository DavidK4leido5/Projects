import "@fontsource-variable/geist";
import { StrictMode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { AuthGate } from "@/components/auth/auth-gate";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { queryClient } from "@/lib/query-client";
import { ensureSessionStarted } from "@/stores/session-store";
import { router } from "./router";
import "./styles.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Taskflow could not start: #root is missing from index.html.");
}

/**
 * A deploy replaces hashed chunks, so a tab holding the old manifest can fail a
 * dynamic import. Vite surfaces that as vite:preloadError. Reload once to pick
 * up the new manifest; if the failure survives the reload, let it bubble to the
 * route error element instead of looping forever.
 */
const PRELOAD_RELOAD_KEY = "taskflow:preload-reload-at";
const PRELOAD_RELOAD_WINDOW_MS = 60_000;

window.addEventListener("vite:preloadError", (event) => {
  let lastReloadAt: number;
  try {
    lastReloadAt = Number(window.sessionStorage.getItem(PRELOAD_RELOAD_KEY) ?? "0");
  } catch {
    lastReloadAt = 0;
  }
  if (Date.now() - lastReloadAt < PRELOAD_RELOAD_WINDOW_MS) return;

  event.preventDefault();
  try {
    window.sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()));
  } catch {
    // Session storage can be unavailable in private modes; reloading once is
    // still better than showing a dead route.
  }
  window.location.reload();
});

// Restores the persisted Supabase session into the session store. The router is
// already preloading the current path's chunk from ./router.
ensureSessionStarted();

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AuthGate>
            <RouterProvider router={router} />
          </AuthGate>
          <Toaster position="top-center" richColors closeButton />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
);
