import { useState } from "react";
import { Link } from "@/components/shared/app-link";
import { usePathname } from "@/lib/navigation";
import {
  Inbox,
  LayoutGrid,
  ListChecks,
  ListPlus,
  Plus,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { currentUser, tasks } from "@/lib/data-store";
import { cn } from "@/lib/utils";
import { isTaskDetailRoute } from "./breadcrumbs";

// INTEGRATION: swap for the real unread inbox count once the inbox query exists.
const inboxCount = tasks.filter(
  (task) =>
    task.status === "in_review" && task.assignees.some((member) => member.id === currentUser.id),
).length;

interface NavSlotProps {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  badge?: number;
}

function NavSlot({ href, label, icon: Icon, active, badge }: NavSlotProps) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl text-[10px] leading-none transition-colors",
        active ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <span className="relative">
        <Icon className="size-5" strokeWidth={active ? 2.4 : 1.9} aria-hidden="true" />
        {badge ? (
          <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-semibold tabular-nums leading-none text-white">
            {badge > 9 ? "9+" : badge}
          </span>
        ) : null}
      </span>
      <span className="truncate">{label}</span>
    </Link>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const [createOpen, setCreateOpen] = useState(false);

  // Task detail renders its own contextual bottom bar.
  if (isTaskDetailRoute(pathname)) return null;

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-card/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid h-14 max-w-md grid-cols-5 items-stretch px-2">
          <NavSlot href="/boards" label="Boards" icon={LayoutGrid} active={isActive("/boards")} />
          <NavSlot
            href="/my-tasks"
            label="My Tasks"
            icon={ListChecks}
            active={isActive("/my-tasks")}
          />
          <div className="flex items-center justify-center">
            <Button
              size="icon"
              aria-label="Create new"
              onClick={() => setCreateOpen(true)}
              className="size-11 rounded-full bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              <Plus className="size-5" aria-hidden="true" />
            </Button>
          </div>
          <NavSlot
            href="/inbox"
            label="Inbox"
            icon={Inbox}
            active={isActive("/inbox")}
            badge={inboxCount}
          />
          <NavSlot href="/profile" label="Profile" icon={UserRound} active={isActive("/profile")} />
        </div>
      </nav>

      <Drawer open={createOpen} onOpenChange={setCreateOpen} showSwipeHandle>
        <DrawerContent className="pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <DrawerHeader className="px-5 pb-1 text-left">
            <DrawerTitle className="font-heading text-sm font-semibold">Create</DrawerTitle>
            <DrawerDescription className="text-xs">
              Start a task or open a fresh board.
            </DrawerDescription>
          </DrawerHeader>
          <div className="flex flex-col gap-1 px-3 pb-1">
            {/* INTEGRATION: replace the toast with the task composer route/drawer once it ships. */}
            <button
              type="button"
              onClick={() => {
                setCreateOpen(false);
                toast("Task composer is not wired up in this build");
              }}
              className="flex h-12 items-center gap-3 rounded-xl border border-border/70 bg-background px-3 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-muted/50"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <ListPlus className="size-4" aria-hidden="true" />
              </span>
              New task
            </button>
            <Link
              href="/boards?new=1"
              onClick={() => setCreateOpen(false)}
              className="flex h-12 items-center gap-3 rounded-xl border border-border/70 bg-background px-3 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-muted/50"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-foreground text-background">
                <LayoutGrid className="size-4" aria-hidden="true" />
              </span>
              New board
            </Link>
          </div>
          <DrawerFooter className="pt-2">
            <DrawerClose
              render={
                <Button variant="ghost" className="h-10 w-full text-[13px] text-muted-foreground" />
              }
            >
              Cancel
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </>
  );
}
