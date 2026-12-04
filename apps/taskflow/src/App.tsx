import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/app-shell";
import BoardsRoute from "@/pages/boards";
import BoardPage from "@/pages/board";
import TaskPage from "@/pages/task";
import InboxPage from "@/pages/inbox";
import MyTasksPage from "@/pages/my-tasks";
import ProfilePage from "@/pages/profile";

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<Navigate to="/boards" replace />} />
        <Route path="/boards" element={<BoardsRoute />} />
        <Route path="/boards/:boardId" element={<BoardPage />} />
        <Route path="/boards/:boardId/tasks/:taskId" element={<TaskPage />} />
        <Route path="/my-tasks" element={<MyTasksPage />} />
        <Route path="/inbox" element={<InboxPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="*" element={<Navigate to="/boards" replace />} />
      </Route>
    </Routes>
  );
}
