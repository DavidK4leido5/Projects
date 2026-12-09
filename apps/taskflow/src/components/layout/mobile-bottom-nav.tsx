import { Link } from "@/components/shared/app-link";
import { usePathname, useRouter } from "@/lib/navigation";
import { Inbox, LayoutGrid, ListChecks, Plus, UserRound, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNotificationUnreadCount } from "@/hooks/use-notifications";
import { cn } from "@/lib/utils";
import { isTaskDetailRoute } from "./breadcrumbs";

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
          <span
            aria-label={`${badge} unread notification${badge === 1 ? "" : "s"}`}
            className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-semibold tabular-nums leading-none text-white"
          >
            {badge > 99 ? "99+" : badge}
          </span>
        ) : null}
      </span>
      <span className="truncate">{label}</span>
    </Link>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const unreadCount = useNotificationUnreadCount();
  const boardMatch = pathname.match(/^\/boards\/([^/]+)$/);
  const isBoard = boardMatch !== null && !isTaskDetailRoute(pathname);
  function create() {
    if (isBoard) {
      const params = new URLSearchParams(window.location.search);
      params.set("newTask", "1");
      router.push(`${pathname}?${params.toString()}`);
      return;
    }
    router.push("/boards?new=1");
  }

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
              aria-label={isBoard ? "Add task" : "Create board"}
              onClick={create}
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
            badge={unreadCount}
          />
          <NavSlot href="/profile" label="Profile" icon={UserRound} active={isActive("/profile")} />
        </div>
      </nav>
    </>
  );
}
