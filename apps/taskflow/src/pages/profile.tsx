import { LogOut } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { useWorkspace } from "@/hooks/use-workspace";
import { getAvatarGradient, getInitials } from "@/lib/task-utils";
import { cn } from "@/lib/utils";

const workspaceName = "Taskflow";
const workspaceLabel = "Northstar Studio";

export default function ProfilePage() {
  const { currentUser } = useWorkspace();

  return (
    <section className="flex w-full flex-1 flex-col gap-4">
      <header>
        <p className="text-[12px] text-muted-foreground">Your account and appearance.</p>
      </header>

      <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-background p-4">
        <Avatar size="lg">
          <AvatarFallback
            className={cn(
              "bg-gradient-to-br text-[12px] font-semibold",
              getAvatarGradient(currentUser.id),
            )}
          >
            {getInitials(currentUser.name)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-foreground">{currentUser.name}</p>
          <p className="truncate text-[11px] text-muted-foreground">{workspaceLabel}</p>
        </div>
        <Badge
          variant="secondary"
          className="ml-auto h-5 shrink-0 rounded-full px-2 text-[10px] font-medium"
        >
          Member
        </Badge>
      </div>

      <div className="rounded-xl border border-border/70 bg-background">
        <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[12.5px] font-medium text-foreground">Appearance</p>
            <p className="text-[11px] text-muted-foreground">Light, dark, or match your system.</p>
          </div>
          <ThemeToggle />
        </div>

        <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[12.5px] font-medium text-foreground">Workspace</p>
            <p className="truncate text-[11px] text-muted-foreground">{workspaceLabel}</p>
          </div>
          <Badge variant="outline" className="h-5 shrink-0 rounded-full px-2 text-[10px]">
            {workspaceName}
          </Badge>
        </div>

        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[12.5px] font-medium text-foreground">Sign out</p>
            <p className="text-[11px] text-muted-foreground">End this demo session.</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void supabase.auth.signOut()}
            className="shrink-0 gap-1.5 text-[12px]"
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </div>
    </section>
  );
}
