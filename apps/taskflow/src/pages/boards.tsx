import { useSearchParams } from "react-router-dom";
import { BoardsPage } from "@/components/boards/boards-page";
import { boards, currentUser, tasks } from "@/lib/data-store";

// INTEGRATION: replace the mock-data imports below with the workspace data layer.
// ?new=1 is the only URL state this page reads; the modal opens once on arrival.
export default function BoardsRoute() {
  const [searchParams] = useSearchParams();

  return (
    <BoardsPage
      initialBoards={boards}
      tasks={tasks}
      currentUser={currentUser}
      openNewOnLoad={searchParams.get("new") === "1"}
    />
  );
}
