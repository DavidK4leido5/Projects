import { lazy, Suspense, useState } from "react";
import { Link } from "@/components/shared/app-link";
import { usePathname, useRouter } from "@/lib/navigation";
import {
  ChevronDown,
  ChevronsUpDown,
  Inbox,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  Settings,
  UserRound,
  Users,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { AvatarGroup } from "@/components/shared/avatar-group";
import { useNotificationUnreadCount } from "@/hooks/use-notifications";
import { useWorkspace } from "@/hooks/use-workspace";
import { usePermissions } from "@/hooks/use-permissions";
import { ACTIONS } from "@/permissions/policy";
import { signOut } from "@/stores/session-store";
import { getAvatarGradient, getInitials } from "@/lib/task-utils";
import { tintStyles } from "@/lib/tone-styles";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app-store";
import { ThemeToggle } from "./theme-toggle";

const workspace = { name: "Taskflow", label: "Northstar Studio" };

const GlobalAdminMembersDialog = lazy(() =>
  import("@/components/members/global-members-dialog").then((module) => ({
    default: module.GlobalMembersDialog,
  })),
);

const navItemClass =
  "h-8 gap-2.5 rounded-lg px-2 text-[13px] font-normal text-muted-foreground transition-colors hover:bg-black/[0.035] hover:text-foreground data-active:bg-card data-active:font-medium data-active:text-foreground data-active:shadow-[0_1px_2px_rgba(0,0,0,0.05)] data-active:ring-1 data-active:ring-border/70 dark:hover:bg-white/[0.05] dark:data-active:bg-card";

const groupLabelClass =
  "flex h-6 w-full items-center rounded-md px-2 text-[10.5px] font-semibold tracking-[0.08em] text-muted-foreground/70 uppercase";

interface SidebarNavItemProps {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  badge?: number;
}

function SidebarNavItem({ href, label, icon: Icon, active, badge }: SidebarNavItemProps) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link href={href} />}
        isActive={active}
        tooltip={label}
        className={navItemClass}
      >
        <Icon aria-hidden="true" />
        <span className="truncate">{label}</span>
        {badge ? (
          <Badge
            variant="secondary"
            aria-label={`${badge} unread notification${badge === 1 ? "" : "s"}`}
            className="ml-auto h-5 min-w-5 justify-center rounded-full border-0 bg-foreground/[0.06] px-1.5 text-[10px] font-medium text-muted-foreground tabular-nums group-data-[collapsible=icon]:hidden"
          >
            {badge > 99 ? "99+" : badge}
          </Badge>
        ) : null}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const openCommandPalette = useAppStore((state) => state.openCommandPalette);
  const { boards, currentUser, members } = useWorkspace();
  const { can, isAdmin } = usePermissions();
  const unreadCount = useNotificationUnreadCount();
  const canCreateBoard = can(ACTIONS.boardCreate);
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const [membersOpen, setMembersOpen] = useState(false);

  const pinnedBoards = boards.filter((board) => board.pinned);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const isBoardActive = (boardId: string) =>
    pathname === `/boards/${boardId}` || pathname.startsWith(`/boards/${boardId}/`);

  return (
    <Sidebar
      collapsible="icon"
      style={{ borderRightWidth: 0 }}
      className="[&>[data-slot=sidebar-inner]]:bg-transparent"
    >
      <aside aria-label="Workspace navigation" className="flex h-full min-h-0 flex-col">
        <SidebarHeader className="gap-1 p-2">
          <div className="flex items-center gap-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1">
            <Link
              href="/boards"
              aria-label={`${workspace.name} home`}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-lg group-data-[collapsible=icon]:flex-none"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-foreground text-[11px] font-semibold text-background">
                T
              </span>
              <span className="min-w-0 group-data-[collapsible=icon]:hidden">
                <span className="block truncate text-[13px] font-semibold leading-tight text-foreground">
                  {workspace.name}
                </span>
                <span className="block truncate text-[10.5px] leading-tight text-muted-foreground">
                  {workspace.label}
                </span>
              </span>
            </Link>
            <SidebarTrigger
              aria-label="Toggle sidebar"
              className="ml-auto size-7 shrink-0 text-muted-foreground group-data-[collapsible=icon]:ml-0"
            />
          </div>

          <SidebarMenu className="mt-1 gap-1">
            {canCreateBoard ? (
              <SidebarMenuItem>
                <SidebarMenuButton
                  render={<Link href="/boards?new=1" />}
                  tooltip="New board"
                  className="h-8 gap-2 rounded-lg border border-sidebar-border bg-card px-2 text-[13px] font-medium text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:bg-card hover:ring-1 hover:ring-border/70 dark:bg-card"
                >
                  <Plus aria-hidden="true" />
                  <span className="truncate">New board</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ) : null}
            <SidebarMenuItem>
              <button
                type="button"
                onClick={() => openCommandPalette()}
                aria-label="Search boards and pages"
                className="flex h-8 w-full items-center gap-2 rounded-lg border border-transparent px-2 text-[13px] text-muted-foreground transition-colors hover:bg-black/[0.035] hover:text-foreground group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0 dark:hover:bg-white/[0.05]"
              >
                <Search className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate group-data-[collapsible=icon]:hidden">Search</span>
                <kbd className="ml-auto rounded border border-border/70 bg-background px-1 py-0.5 font-sans text-[10px] leading-none text-muted-foreground group-data-[collapsible=icon]:hidden">
                  ⌘K
                </kbd>
              </button>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent className="pb-2">
          <nav aria-label="Primary" className="flex flex-col">
            <SidebarGroup className="pt-0">
              <SidebarGroupLabel className={groupLabelClass}>Main Menu</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  {/* INTEGRATION: Dashboard becomes /dashboard once a dedicated overview route exists; it maps to the boards home today. */}
                  <SidebarNavItem
                    href="/boards"
                    label="Dashboard"
                    icon={LayoutDashboard}
                    active={pathname === "/boards" || pathname === "/"}
                  />
                  <SidebarNavItem
                    href="/my-tasks"
                    label="My Tasks"
                    icon={ListChecks}
                    active={isActive("/my-tasks")}
                  />
                  <SidebarNavItem
                    href="/inbox"
                    label="Inbox"
                    icon={Inbox}
                    active={isActive("/inbox")}
                    badge={unreadCount}
                  />
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            <SidebarGroup>
              <SidebarGroupLabel
                render={
                  <button
                    type="button"
                    onClick={() => setPinnedOpen((open) => !open)}
                    aria-expanded={pinnedOpen}
                    aria-controls="sidebar-pinned-boards"
                  />
                }
                className={cn(
                  groupLabelClass,
                  "cursor-pointer select-none transition-colors hover:text-muted-foreground",
                )}
              >
                <span>Boards</span>
                <ChevronDown
                  className={cn("ml-auto size-3 transition-transform", !pinnedOpen && "-rotate-90")}
                  aria-hidden="true"
                />
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu
                  id="sidebar-pinned-boards"
                  className="gap-0.5 group-data-[collapsible=icon]:hidden"
                >
                  {pinnedBoards.map((board) => (
                    <SidebarMenuItem key={board.id}>
                      <SidebarMenuButton
                        render={<Link href={`/boards/${board.id}`} />}
                        isActive={isBoardActive(board.id)}
                        className="h-7 gap-2 rounded-md px-2 text-[12px] font-normal text-muted-foreground transition-colors hover:bg-black/[0.035] hover:text-foreground data-active:bg-card data-active:font-medium data-active:text-foreground data-active:ring-1 data-active:ring-border/70 dark:hover:bg-white/[0.05] dark:data-active:bg-card"
                      >
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            (tintStyles[board.tint] ?? tintStyles.violet).dot,
                          )}
                          aria-hidden="true"
                        />
                        <span className="truncate">{board.name}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
                <Link
                  href="/boards"
                  className="mt-1 flex h-7 items-center gap-2 rounded-md px-2 text-[12px] text-muted-foreground transition-colors hover:bg-black/[0.035] hover:text-foreground group-data-[collapsible=icon]:hidden dark:hover:bg-white/[0.05]"
                >
                  <span
                    className="size-1.5 shrink-0 rounded-full border border-muted-foreground/40"
                    aria-hidden="true"
                  />
                  All boards
                </Link>
              </SidebarGroupContent>
            </SidebarGroup>

            <SidebarGroup>
              <SidebarGroupLabel className={groupLabelClass}>Workspace</SidebarGroupLabel>
              <SidebarGroupContent>
                <div className="flex items-center gap-2 px-2 py-1 group-data-[collapsible=icon]:hidden">
                  <AvatarGroup members={members} max={4} size="sm" />
                  <span className="ml-auto text-[10.5px] text-muted-foreground">
                    {members.length} members
                  </span>
                </div>
                <SidebarMenu className="mt-0.5">
                  {isAdmin ? (
                    <>
                      <SidebarMenuItem>
                        <SidebarMenuButton
                          tooltip="Manage workspace members"
                          onClick={() => setMembersOpen(true)}
                          className={navItemClass}
                        >
                          <Users aria-hidden="true" />
                          <span className="truncate">Manage members</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                      <SidebarMenuItem>
                        <SidebarMenuButton
                          render={<Link href="/admin/users" />}
                          tooltip="User management"
                          className={navItemClass}
                        >
                          <UserCog aria-hidden="true" />
                          <span className="truncate">User management</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    </>
                  ) : null}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </nav>
        </SidebarContent>

        <SidebarFooter className="gap-1 p-2">
          <SidebarMenu className="gap-0.5">
            <SidebarMenuItem>
              {/* INTEGRATION: open the feedback composer once it exists. */}
              <SidebarMenuButton
                tooltip="Feedback"
                onClick={() => toast("Feedback is not wired up in this build")}
                className={navItemClass}
              >
                <MessageSquare aria-hidden="true" />
                <span className="truncate">Feedback</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              {/* INTEGRATION: open settings once the settings route exists. */}
              <SidebarMenuButton
                tooltip="Settings"
                onClick={() => toast("Settings are not wired up in this build")}
                className={navItemClass}
              >
                <Settings aria-hidden="true" />
                <span className="truncate">Settings</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>

          <SidebarSeparator className="mx-0 bg-sidebar-border/70" />

          <div className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    aria-label="Open user menu"
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1.5 text-left transition-colors hover:bg-black/[0.035] group-data-[collapsible=icon]:flex-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-1 dark:hover:bg-white/[0.05]"
                  />
                }
              >
                <Avatar size="sm">
                  <AvatarFallback
                    className={cn(
                      "bg-gradient-to-br text-[10px] font-semibold",
                      getAvatarGradient(currentUser.id),
                    )}
                  >
                    {getInitials(currentUser.name)}
                  </AvatarFallback>
                </Avatar>
                <span className="min-w-0 group-data-[collapsible=icon]:hidden">
                  <span className="block truncate text-[12.5px] font-medium leading-tight text-foreground">
                    {currentUser.name}
                  </span>
                  <span className="block truncate text-[10.5px] leading-tight text-muted-foreground">
                    {workspace.label}
                  </span>
                </span>
                <ChevronsUpDown
                  className="ml-auto size-3.5 shrink-0 text-muted-foreground group-data-[collapsible=icon]:hidden"
                  aria-hidden="true"
                />
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" sideOffset={6} className="w-56">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="py-1.5">
                    <span className="block truncate text-[12.5px] font-medium text-foreground">
                      {currentUser.name}
                    </span>
                    <span className="block truncate text-[10.5px] font-normal text-muted-foreground">
                      {workspace.label}
                    </span>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => router.push("/profile")}
                  className="h-8 gap-2 text-[13px]"
                >
                  <UserRound aria-hidden="true" />
                  Profile
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => toast("Settings are not wired up in this build")}
                  className="h-8 gap-2 text-[13px]"
                >
                  <Settings aria-hidden="true" />
                  Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {/* INTEGRATION: replace with the real sign-out action. */}
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => void signOut()}
                  className="h-8 gap-2 text-[13px]"
                >
                  <LogOut aria-hidden="true" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <div className="group-data-[collapsible=icon]:hidden">
              <ThemeToggle />
            </div>
          </div>
        </SidebarFooter>
        {isAdmin && membersOpen ? (
          <Suspense fallback={null}>
            <GlobalAdminMembersDialog open onOpenChange={setMembersOpen} />
          </Suspense>
        ) : null}
      </aside>
    </Sidebar>
  );
}
