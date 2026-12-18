import {
  LayoutDashboard,
  Building2,
  UtensilsCrossed,
  ClipboardList,
  FileText,
  Wallet,
  BarChart3,
  Settings,
} from "lucide-react";

// Single source for the sidebar links and page titles
export const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/companies", label: "Companies", icon: Building2 },
  { to: "/menu", label: "Menu", icon: UtensilsCrossed },
  { to: "/orders", label: "Orders", icon: ClipboardList },
  { to: "/billing", label: "Billing", icon: FileText },
  { to: "/payments", label: "Payments", icon: Wallet },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/settings", label: "Settings", icon: Settings },
];
