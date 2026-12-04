import { useSearchParams } from "react-router-dom";
import { BoardsPage } from "@/components/boards/boards-page";
import { useWorkspace } from "@/hooks/use-workspace";

export default function BoardsRoute() {
  const { boards, tasks, currentUser } = useWorkspace();
  const [searchParams] = useSearchParams();

  return (
    <BoardsPage
      boards={boards}
      tasks={tasks}
      currentUser={currentUser}
      openNewOnLoad={searchParams.get("new") === "1"}
    />
  );
}
