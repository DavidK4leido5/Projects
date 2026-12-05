import { Link } from "@/components/shared/app-link";
import { usePathname, useRouter } from "@/lib/navigation";
import { useTheme } from "@/components/layout/theme-provider";
import {
  ArrowLeft,
  Inbox,
  LayoutGrid,
  ListChecks,
  Menu,
  Monitor,
  Moon,
  Plus,
  Search,
  Sun,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getRouteMeta, isTaskDetailRoute } from "./breadcrumbs";
import { useWorkspace } from "@/hooks/use-workspace";
import { useAppStore } from "@/stores/app-store";

const menuLinks = [
  { href: "/boards", label: "Boards", icon: LayoutGrid },
  { href: "/my-tasks", label: "My Tasks", icon: ListChecks },
  { href: "/inbox", label: "Inbox", icon: Inbox },
  { href: "/profile", label: "Profile", icon: UserRound },
];

export function MobileTopBar() {
  const pathname = usePathname();
  const router = useRouter();
  const openCommandPalette = useAppStore((state) => state.openCommandPalette);
  const { theme, setTheme } = useTheme();
  const { boards, tasks } = useWorkspace();
  const { title, backHref } = getRouteMeta(pathname, { boards, tasks });

  // The task detail page owns its own sticky mobile app bar.
  if (isTaskDetailRoute(pathname)) return null;

  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-0.5 border-b border-border/60 bg-card/85 px-1.5 backdrop-blur-md lg:hidden">
      {backHref ? (
        <Link
          href={backHref}
          aria-label="Go back"
          className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Link>
      ) : null}

      <p className="min-w-0 flex-1 truncate px-1.5 text-[13px] font-medium tracking-tight text-foreground">
        {title}
      </p>

      <button
        type="button"
        onClick={() => openCommandPalette()}
        aria-label="Search boards and pages"
        className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Search className="size-5" aria-hidden="true" />
      </button>

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open navigation menu"
              className="size-11 shrink-0 rounded-xl text-muted-foreground"
            />
          }
        >
          <Menu className="size-5" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} className="w-60">
          <DropdownMenuGroup>
            {menuLinks.map(({ href, label, icon: Icon }) => (
              <DropdownMenuItem
                key={href}
                onClick={() => router.push(href)}
                className="h-11 gap-2.5 text-[13px]"
              >
                <Icon className="text-muted-foreground" aria-hidden="true" />
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Theme</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={theme} onValueChange={(value) => setTheme(value)}>
              <DropdownMenuRadioItem value="light" className="h-11 gap-2.5 text-[13px]">
                <Sun aria-hidden="true" /> Light
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark" className="h-11 gap-2.5 text-[13px]">
                <Moon aria-hidden="true" /> Dark
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="system" className="h-11 gap-2.5 text-[13px]">
                <Monitor aria-hidden="true" /> System
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            render={<Link href="/boards?new=1" />}
            className="h-11 gap-2.5 text-[13px] font-medium"
          >
            <Plus aria-hidden="true" />
            New board
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
