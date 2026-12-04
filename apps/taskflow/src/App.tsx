import { lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/app-shell";
import { RequireAdmin } from "@/components/permissions";
import { AuthCallback } from "@/components/auth/auth-callback";

const BoardsRoute = lazy(() => import("@/pages/boards"));
const BoardPage = lazy(() => import("@/pages/board"));
const TaskPage = lazy(() => import("@/pages/task"));
const InboxPage = lazy(() => import("@/pages/inbox"));
const MyTasksPage = lazy(() => import("@/pages/my-tasks"));
const ProfilePage = lazy(() => import("@/pages/profile"));
const AdminUsersPage = lazy(() => import("@/pages/admin-users"));

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<Navigate to="/boards" replace />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/boards" element={<BoardsRoute />} />
        <Route path="/boards/:boardId" element={<BoardPage />} />
        <Route path="/boards/:boardId/tasks/:taskId" element={<TaskPage />} />
        <Route path="/my-tasks" element={<MyTasksPage />} />
        <Route path="/inbox" element={<InboxPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route
          path="/admin/users"
          element={
            <RequireAdmin>
              <AdminUsersPage />
            </RequireAdmin>
          }
        />
        <Route path="*" element={<Navigate to="/boards" replace />} />
      </Route>
    </Routes>
  );
}
