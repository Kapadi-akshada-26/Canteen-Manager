import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  const { admin, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // The free server sleeps when unused and takes about a minute to wake.
  // Ping it as soon as the login page opens, so it is awake by the time the form is filled in.
  useEffect(() => {
    api.get("/health").catch(() => {});
  }, []);

  if (admin) return <Navigate to="/" replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password);
      navigate(location.state?.from?.pathname || "/", { replace: true });
    } catch (err) {
      setError(errorMessage(err, "Login failed"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-svh gap-3 p-3 lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden rounded-[2rem] bg-brand-ink p-12 text-white lg:flex">
        <div className="absolute -top-24 -right-24 size-96 rounded-full bg-brand-tangerine/40 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 size-96 rounded-full bg-brand-emerald/25 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="size-10" />
          <span className="font-display text-2xl font-extrabold tracking-tight">
            Meal<span className="text-brand-tangerine">Flow</span>
          </span>
        </div>
        <div className="relative max-w-lg">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold backdrop-blur">
            <span className="size-1.5 rounded-full bg-brand-emerald" /> Corporate canteen, sorted
          </p>
          <h2 className="font-display text-5xl leading-[1.05] font-bold tracking-tight">
            Meals out. <span className="text-brand-tangerine">Bills in.</span> Dues tracked.
          </h2>
          <p className="mt-5 text-white/70">
            Record daily deliveries, generate GST invoices in a click and always know what each company owes.
          </p>
        </div>
        <p className="relative text-sm text-white/40">Satpur MIDC, Nashik</p>
      </div>

      <div className="flex items-center justify-center rounded-[2rem] bg-card p-6 lg:border">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <img src="/favicon.svg" alt="" className="size-9" />
            <span className="font-display text-xl font-extrabold tracking-tight">
              Meal<span className="text-brand-tangerine">Flow</span>
            </span>
          </div>
          <h1 className="text-3xl font-bold">Welcome back</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Sign in with your canteen admin account.</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {error && (
              <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting && <Loader2 className="animate-spin" />}
              Sign in
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
