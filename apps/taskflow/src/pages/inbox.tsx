import { Inbox, Search } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";

export default function InboxPage() {
  return (
    <section className="flex w-full flex-1 flex-col gap-4">
      <header>
        <p className="text-[12px] text-muted-foreground">
          Mentions, comments, and task updates land here.
        </p>
      </header>

      <EmptyState
        icon={Inbox}
        title="You're all caught up"
        description="Nothing needs your attention. New mentions and task updates will appear here."
        className="mx-auto w-full max-w-xl py-12"
      />

      <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Search className="size-3.5" aria-hidden="true" />
        Tip: press ⌘K to search boards and pages.
      </p>
    </section>
  );
}
