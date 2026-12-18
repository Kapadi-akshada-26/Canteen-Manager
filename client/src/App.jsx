import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "@/context/AuthContext";
import ProtectedRoute from "@/components/layout/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import LoginPage from "@/pages/LoginPage";
import DashboardPage from "@/pages/DashboardPage";
import ComingSoonPage from "@/pages/ComingSoonPage";

const PLANNED = [
  { path: "companies", title: "Companies", milestone: "Milestone 4" },
  { path: "menu", title: "Menu", milestone: "Milestone 4" },
  { path: "orders", title: "Orders", milestone: "Milestone 4" },
  { path: "billing", title: "Billing", milestone: "Milestone 5" },
  { path: "payments", title: "Payments", milestone: "Milestone 5" },
  { path: "reports", title: "Reports", milestone: "Milestone 6" },
  { path: "settings", title: "Settings", milestone: "a later milestone" },
];

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route index element={<DashboardPage />} />
              {PLANNED.map((p) => (
                <Route key={p.path} path={p.path} element={<ComingSoonPage title={p.title} milestone={p.milestone} />} />
              ))}
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
