import type { Metadata } from "next";
import { BoardsPage } from "@/components/boards/boards-page";
import { boards, currentUser, tasks } from "@/lib/mock-data";

export const metadata: Metadata = {
  title: "Boards",
  description: "Browse every board in the workspace, grouped by scope and activity.",
};

// INTEGRATION: replace the mock-data imports below with the workspace data layer.
// ?new=1 is the only URL state this page reads; the modal opens once on arrival.
export default async function BoardsRoute({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;

  return (
    <BoardsPage
      initialBoards={boards}
      tasks={tasks}
      currentUser={currentUser}
      openNewOnLoad={params.new === "1"}
    />
  );
}
