import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import {
  parseBoardListParams,
  serializeBoardListParams,
  useBoardListParams,
  type BoardListParams,
} from "@/lib/board-view-params";
import { BoardsPage } from "@/components/boards/boards-page";
import { useWorkspace } from "@/hooks/use-workspace";

export default function BoardsRoute() {
  const { boards, tasks, currentUser } = useWorkspace();
  const { params } = useBoardListParams();
  const [, setSearchParams] = useSearchParams();

  // Merge against the live URL, not a render snapshot: a debounced search
  // commit and a quick filter click must not clobber each other.
  const onParamsChange = useCallback(
    (next: Partial<BoardListParams>) => {
      const current = new URLSearchParams(window.location.search);
      setSearchParams(serializeBoardListParams({ ...parseBoardListParams(current), ...next }), {
        replace: true,
      });
    },
    [setSearchParams],
  );

  return (
    <BoardsPage
      boards={boards}
      tasks={tasks}
      currentUser={currentUser}
      params={params}
      onParamsChange={onParamsChange}
    />
  );
}
