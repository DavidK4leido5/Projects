import { ShieldX } from "lucide-react";
import { Link } from "@/components/shared/app-link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface AccessDeniedProps {
  title?: string;
  description?: string;
}

export function AccessDenied({
  title = "Access denied",
  description = "You don't have permission to view this page.",
}: AccessDeniedProps) {
  return (
    <div className="flex min-h-[60svh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl border border-border/80 bg-card p-6 text-center">
        <span className="mx-auto flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <ShieldX className="size-5" aria-hidden="true" />
        </span>
        <h1 className="mt-3 text-[15px] font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{description}</p>
        <Link
          href="/boards"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-4")}
        >
          Back to boards
        </Link>
      </div>
    </div>
  );
}
