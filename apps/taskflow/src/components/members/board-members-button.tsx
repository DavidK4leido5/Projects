import { useState } from "react";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/hooks/use-workspace";
import { usePermissions } from "@/hooks/use-permissions";
import { ACTIONS } from "@/permissions/policy";
import { BoardMembersDialog } from "./board-members-dialog";

interface BoardMembersButtonProps {
  boardId: string;
  boardName: string;
  /** Kept for callers from the previous board-role model. */
  currentRole?: string;
  canManage?: boolean;
}

export function BoardMembersButton({ boardId, boardName }: BoardMembersButtonProps) {
  const { boards } = useWorkspace();
  const { can } = usePermissions();
  const [open, setOpen] = useState(false);
  const board = boards.find((item) => item.id === boardId);
  const count = board?.memberCount ?? board?.members.length;
  const manage = can(ACTIONS.boardMembersManage, { boardId, isMember: true });
  const label = manage ? "Manage board members" : "View board members";

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 gap-1 px-1.5 text-[11px] text-muted-foreground"
        aria-label={
          label + " for " + boardName + (typeof count === "number" ? ", " + count + " members" : "")
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        title={label}
        onClick={() => setOpen(true)}
      >
        <Users className="size-3.5" aria-hidden="true" />
        {typeof count === "number" ? <span className="tabular-nums">{count}</span> : null}
      </Button>
      <BoardMembersDialog
        boardId={boardId}
        boardName={boardName}
        open={open}
        onOpenChange={setOpen}
        canManage={manage}
      />
    </>
  );
}
