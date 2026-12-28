import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useSignedIn } from "@/auth/AuthProvider";
import { RequireAuth, RequireRole } from "@/auth/guards";
import { ToastProvider } from "@/components/Toast";
import { AppShell } from "@/components/AppShell";
import { LoginPage } from "@/pages/LoginPage";
import { SignUpPage } from "@/pages/SignUpPage";
import { ForgotPasswordPage } from "@/pages/ForgotPasswordPage";
import { AuthActionPage } from "@/pages/AuthActionPage";
import { BoardsPage } from "@/pages/BoardsPage";
import { HuddlePage } from "@/pages/HuddlePage";
import { BoardPage } from "@/pages/BoardPage";
import { MyTasksPage } from "@/pages/MyTasksPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { NotificationsPage } from "@/pages/NotificationsPage";
import { UpdatesPage } from "@/pages/UpdatesPage";
import { ProductPage } from "@/pages/ProductPage";
import { ItemPage } from "@/pages/ItemPage";
import { TicketPage } from "@/pages/TicketPage";
import { ProfilePage } from "@/pages/ProfilePage";
import { AdminUsersPage } from "@/pages/AdminUsersPage";
import { NotFoundPage } from "@/pages/NotFoundPage";

/** Where "/" goes: admins see their boards as before; everyone else lands on Updates. */
function HomeRoute() {
  const { role } = useSignedIn();
  return role === "admin" ? <BoardsPage /> : <Navigate to="/updates" replace />;
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "") || undefined}>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignUpPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/auth/action" element={<AuthActionPage />} />
            <Route
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            >
              <Route index element={<HomeRoute />} />
              <Route path="boards" element={<BoardsPage />} />
              <Route path="boards/:boardId/*" element={<BoardPage />} />
              <Route path="my-tasks" element={<MyTasksPage />} />
              <Route path="products/:productId" element={<ProductPage />} />
              <Route path="items/:taskId" element={<ItemPage />} />
              <Route path="updates" element={<UpdatesPage />} />
              <Route
                path="dashboard"
                element={
                  <RequireRole roles={["admin"]}>
                    <DashboardPage />
                  </RequireRole>
                }
              />
              <Route path="huddle" element={<HuddlePage />} />
              <Route path="huddle/:section" element={<HuddlePage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="tickets/:ticketId" element={<TicketPage />} />
              <Route
                path="admin/users"
                element={
                  <RequireRole roles={["admin"]}>
                    <AdminUsersPage />
                  </RequireRole>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
