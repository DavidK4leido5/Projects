import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  /**
   * Clears the caught error when the value changes. The shell passes the
   * pathname so navigating away from a broken page recovers without a reload.
   */
  resetKey?: unknown;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Local render boundary for non-route surfaces (shell chrome, drawers, widgets).
 * Route-level failures are handled per-leaf by the router's errorElement, so a
 * broken page never blanks the whole shell.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidUpdate(previousProps: ErrorBoundaryProps) {
    if (this.state.error && previousProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Taskflow render error", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.fallback) return this.props.fallback;

    return (
      <div className="flex min-h-[50svh] items-center justify-center p-6" role="alert">
        <div className="w-full max-w-[420px] rounded-xl border border-border/80 bg-card p-6">
          <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
            <AlertTriangle className="size-4 text-destructive" aria-hidden="true" />
            Something went wrong
          </div>
          <p className="mb-4 text-[12px] leading-relaxed text-muted-foreground">
            {this.state.error.message || "This view could not be rendered."}
          </p>
          <Button onClick={() => window.location.reload()} className="h-8 gap-1.5 text-[12px]">
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Reload
          </Button>
        </div>
      </div>
    );
  }
}
