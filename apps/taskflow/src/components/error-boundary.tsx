import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Taskflow render error", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.fallback) return this.props.fallback;

    return (
      <div className="flex min-h-[60svh] items-center justify-center p-6">
        <div className="w-full max-w-[420px] rounded-xl border border-border/80 bg-card p-6">
          <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
            <AlertTriangle className="size-4 text-destructive" />
            Something went wrong
          </div>
          <p className="mb-4 text-[12px] leading-relaxed text-muted-foreground">
            {this.state.error.message || "This view could not be rendered."}
          </p>
          <Button onClick={() => window.location.reload()} className="h-8 gap-1.5 text-[12px]">
            <RefreshCw className="size-3.5" />
            Reload
          </Button>
        </div>
      </div>
    );
  }
}
