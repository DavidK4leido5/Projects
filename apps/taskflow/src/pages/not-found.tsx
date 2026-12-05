import { Compass } from "lucide-react";
import { Link } from "@/components/shared/app-link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Real 404 destination: unknown paths keep the shell and offer a way home. */
export default function NotFoundPage() {
  return (
    <div className="flex min-h-[60svh] flex-1 items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px] rounded-xl border border-border/80 bg-card p-6 text-center">
        <span className="mx-auto flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Compass className="size-5" aria-hidden="true" />
        </span>
        <p className="mt-3 text-[10.5px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
          404
        </p>
        <h1 className="mt-1 text-[15px] font-semibold tracking-tight">This page does not exist</h1>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
          The link may be outdated, or the page was moved. Head back to your boards to keep working.
        </p>
        <Link
          href="/boards"
          className={cn(buttonVariants({ variant: "default", size: "sm" }), "mt-4 h-8 text-[12px]")}
        >
          Back to boards
        </Link>
      </div>
    </div>
  );
}
