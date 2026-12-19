import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { ChevronDown, LogOut, Plus, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { NAV_ITEMS } from "./nav";

const PILLS = NAV_ITEMS.filter((n) => n.inPills !== false);

function NavPills({ className }) {
  return (
    <nav className={cn("flex items-center gap-1 rounded-full bg-muted/80 p-1", className)} aria-label="Main">
      {PILLS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/"}
          className={({ isActive }) =>
            cn(
              "flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-all",
              isActive
                ? "bg-white text-foreground shadow-[0_1px_3px_rgba(16,24,40,0.12)]"
                : "text-muted-foreground hover:bg-white/60 hover:text-foreground",
            )
          }
        >
          <Icon className="size-4" />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

function AccountMenu() {
  const { admin, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  // Close when clicking anywhere else or pressing Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const initials = (admin?.name ?? "A")
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-full border bg-card py-1 pr-3 pl-1 text-sm font-medium transition-colors hover:bg-muted"
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-brand-ink text-xs font-bold text-white">{initials}</span>
        <span className="hidden max-w-36 truncate md:inline">{admin?.name}</span>
        <ChevronDown className="size-4 text-muted-foreground" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-60 rounded-2xl border bg-card p-1.5 shadow-xl">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold">{admin?.name}</p>
            <p className="truncate text-xs text-muted-foreground">{admin?.email}</p>
          </div>
          <div className="my-1 h-px bg-border" />
          <Link
            to="/settings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-muted"
          >
            <Settings className="size-4" /> Business settings
          </Link>
          <button
            role="menuitem"
            onClick={logout}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-destructive hover:bg-red-50"
          >
            <LogOut className="size-4" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}

export function Logo({ className }) {
  return (
    <Link to="/" className={cn("flex shrink-0 items-center gap-2", className)}>
      <img src="/favicon.svg" alt="" className="size-9" />
      <span className="font-display text-lg leading-none font-extrabold tracking-tight">
        Meal<span className="text-brand-tangerine">Flow</span>
      </span>
    </Link>
  );
}

export default function AppLayout() {
  return (
    <div className="min-h-svh">
      <header className="sticky top-0 z-30 px-3 pt-3 sm:px-6">
        <div className="mx-auto max-w-[1400px] rounded-[1.75rem] border bg-white/85 px-3 py-2.5 shadow-[0_8px_30px_-12px_rgba(16,24,40,0.12)] backdrop-blur-md">
          <div className="flex items-center gap-3">
            <Logo className="pl-1" />
            <NavPills className="mx-auto hidden xl:flex" />
            <div className="ml-auto flex items-center gap-2 xl:ml-0">
              <Link
                to="/orders/new"
                className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-[0_6px_16px_-6px_rgba(255,90,31,0.6)] transition-colors hover:bg-brand-tangerine-dark"
              >
                <Plus className="size-4" />
                <span className="hidden sm:inline">New order</span>
              </Link>
              <AccountMenu />
            </div>
          </div>
          {/* Below 1280px the pills move to a second, swipeable row */}
          <div className="-mx-1 mt-2.5 overflow-x-auto px-1 pb-0.5 xl:hidden [scrollbar-width:none]">
            <NavPills className="w-max" />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] px-3 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
