import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "@/context/AuthContext";
import { Toaster } from "@/components/ui/sonner";
import ProtectedRoute from "@/components/layout/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import LoginPage from "@/pages/LoginPage";
import DashboardPage from "@/pages/DashboardPage";
import ComingSoonPage from "@/pages/ComingSoonPage";
import CompaniesPage from "@/pages/companies/CompaniesPage";
import CompanyDetailPage from "@/pages/companies/CompanyDetailPage";
import MenuPage from "@/pages/menu/MenuPage";
import OrdersPage from "@/pages/orders/OrdersPage";
import OrderFormPage from "@/pages/orders/OrderFormPage";
import OrderDetailPage from "@/pages/orders/OrderDetailPage";

const PLANNED = [
  { path: "billing", title: "Billing", milestone: "Milestone 5" },
  { path: "payments", title: "Payments", milestone: "Milestone 5" },
  { path: "reports", title: "Reports", milestone: "Milestone 6" },
  { path: "settings", title: "Settings", milestone: "a later milestone" },
];

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Toaster />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="companies" element={<CompaniesPage />} />
              <Route path="companies/:id" element={<CompanyDetailPage />} />
              <Route path="menu" element={<MenuPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route path="orders/new" element={<OrderFormPage />} />
              <Route path="orders/:id" element={<OrderDetailPage />} />
              <Route path="orders/:id/edit" element={<OrderFormPage />} />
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
