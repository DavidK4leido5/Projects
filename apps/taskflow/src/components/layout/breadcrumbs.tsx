import { Fragment } from "react";
import { Link } from "@/components/shared/app-link";
import { usePathname } from "@/lib/navigation";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { useWorkspace } from "@/hooks/use-workspace";
import { cn } from "@/lib/utils";
import type { Board } from "@/types/board";
import type { Task } from "@/types/task";

export interface Crumb {
  label: string;
  href?: string;
}

export interface RouteMeta {
  title: string;
  backHref?: string;
  crumbs: Crumb[];
}

interface RouteWorkspace {
  boards: Board[];
  tasks: Task[];
}

function humanize(segment: string): string {
  return decodeURIComponent(segment)
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

const staticRoutes: Record<string, RouteMeta> = {
  boards: { title: "Boards", crumbs: [{ label: "Boards" }] },
  "my-tasks": { title: "My Tasks", crumbs: [{ label: "My Tasks" }] },
  inbox: { title: "Inbox", crumbs: [{ label: "Inbox" }] },
  profile: { title: "Profile", crumbs: [{ label: "Profile" }] },
};

export function isTaskDetailRoute(pathname: string): boolean {
  return /^\/boards\/[^/]+\/tasks\/[^/]+\/?$/.test(pathname);
}

/** Derives the breadcrumb trail, mobile title and back target from the current pathname. */
export function getRouteMeta(pathname: string, workspace?: RouteWorkspace): RouteMeta {
  const segments = pathname.split("/").filter(Boolean);
  const [root, boardId, section, taskId] = segments;

  if (root === "boards" && boardId) {
    const board = workspace?.boards.find((item) => item.id === boardId);
    const boardName = board?.name ?? humanize(boardId);
    const boardCrumb: Crumb = { label: boardName, href: `/boards/${boardId}` };

    if (section === "tasks" && taskId) {
      const task = workspace?.tasks.find((item) => item.id === taskId);
      const taskTitle = task?.title ?? humanize(taskId);
      return {
        title: taskTitle,
        backHref: `/boards/${boardId}`,
        crumbs: [{ label: "Boards", href: "/boards" }, boardCrumb, { label: taskTitle }],
      };
    }

    return {
      title: boardName,
      backHref: "/boards",
      crumbs: [{ label: "Boards", href: "/boards" }, { label: boardName }],
    };
  }

  if (root && staticRoutes[root]) {
    return staticRoutes[root];
  }

  if (root) {
    return { title: humanize(root), crumbs: [{ label: humanize(root) }] };
  }

  return { title: "Taskflow", crumbs: [{ label: "Taskflow" }] };
}

/** Route metadata resolved against the loaded workspace, without touching the old store. */
export function useRouteMeta(): RouteMeta {
  const pathname = usePathname();
  const { boards, tasks } = useWorkspace();
  return getRouteMeta(pathname, { boards, tasks });
}

export function Breadcrumbs({ className }: { className?: string }) {
  const { crumbs } = useRouteMeta();

  return (
    <Breadcrumb className={cn("min-w-0", className)}>
      <BreadcrumbList className="flex-nowrap gap-1 overflow-hidden text-xs">
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1;
          return (
            <Fragment key={`${crumb.label}-${index}`}>
              {index > 0 ? (
                <BreadcrumbSeparator className="text-muted-foreground/40 [&>svg]:size-3" />
              ) : null}
              <BreadcrumbItem className="min-w-0">
                {isLast || !crumb.href ? (
                  <BreadcrumbPage className="truncate text-xs font-medium text-foreground">
                    {crumb.label}
                  </BreadcrumbPage>
                ) : (
                  <BreadcrumbLink
                    render={<Link href={crumb.href} />}
                    className="truncate text-xs font-normal text-muted-foreground hover:text-foreground"
                  >
                    {crumb.label}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
