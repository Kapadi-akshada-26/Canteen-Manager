import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, FileText, Loader2, Lock, Mail, ShieldCheck, Truck, Wallet } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api, errorMessage } from "@/lib/api";
import { Label } from "@/components/ui/label";
import { FoodVisual } from "@/components/menu/FoodVisual";

export default function LoginPage() {
  const { admin, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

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

  // Colours are written out here (not theme variables) so this page always looks right.
  const field =
    "h-12 w-full rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] pr-4 pl-11 text-[15px] text-[#111827] outline-none transition placeholder:text-[#9CA3AF] focus:border-[#FF5A1F] focus:bg-white focus:ring-4 focus:ring-[#FF5A1F]/15";

  return (
    <div className="min-h-svh bg-[#FFF7F2] p-3 sm:p-4">
      <div className="mx-auto grid min-h-[calc(100svh-1.5rem)] max-w-[1400px] gap-3 sm:min-h-[calc(100svh-2rem)] lg:grid-cols-[1.15fr_1fr]">
        {/* Brand panel */}
        <div className="relative hidden overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#FF5A1F] via-[#FF6B2C] to-[#FF9A5A] p-10 text-white lg:flex lg:flex-col xl:p-12">
          <div className="pointer-events-none absolute -top-32 -right-32 size-[28rem] rounded-full bg-white/15" />
          <div className="pointer-events-none absolute -bottom-40 -left-24 size-[26rem] rounded-full bg-[#FFD9C2]/35 blur-2xl" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.18)_1px,transparent_0)] [background-size:22px_22px]" />

          <div className="relative flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-white shadow-lg">
              <img src="/favicon.svg" alt="" className="size-8" />
            </span>
            <span className="font-display text-2xl font-extrabold tracking-tight">MealFlow</span>
          </div>

          <div className="relative mt-auto max-w-xl">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/20 px-3.5 py-1.5 text-xs font-semibold backdrop-blur">
              <span className="size-2 rounded-full bg-[#34D399] shadow-[0_0_0_3px_rgba(52,211,153,0.35)]" />
              Corporate canteen, sorted
            </p>
            <h2 className="font-display text-5xl leading-[1.02] font-extrabold tracking-tight xl:text-6xl">
              Meals out.
              <br />
              Bills in.
              <br />
              <span className="text-[#111827]">Dues tracked.</span>
            </h2>
            <p className="mt-5 max-w-md text-base text-white/85">
              Record daily deliveries, generate GST invoices in a click and always know what each company owes.
            </p>
          </div>

          {/* Feature tiles with dish visuals */}
          <div className="relative mt-10 grid grid-cols-3 gap-3">
            {[
              { icon: Truck, title: "Live orders", text: "Pending to delivered", category: "LUNCH" },
              { icon: FileText, title: "GST invoices", text: "PDF in one click", category: "TEA" },
              { icon: Wallet, title: "Dues tracked", text: "Every rupee, every company", category: "BREAKFAST" },
            ].map(({ icon: Icon, title, text, category }) => (
              <div key={title} className="overflow-hidden rounded-3xl bg-white text-[#111827] shadow-[0_20px_40px_-20px_rgba(17,24,39,0.45)]">
                <FoodVisual category={category} className="h-20" iconClassName="size-9" />
                <div className="p-3.5">
                  <p className="flex items-center gap-1.5 text-sm font-bold">
                    <Icon className="size-4 text-[#FF5A1F]" /> {title}
                  </p>
                  <p className="mt-0.5 text-xs text-[#6B7280]">{text}</p>
                </div>
              </div>
            ))}
          </div>

          <p className="relative mt-8 text-sm text-white/70">Satpur MIDC, Nashik</p>
        </div>

        {/* Sign-in card */}
        <div className="flex items-center justify-center rounded-[2rem] border border-[#F3E8E1] bg-white p-6 shadow-[0_10px_40px_-20px_rgba(255,90,31,0.25)] sm:p-10">
          <div className="w-full max-w-sm">
            <div className="mb-10 flex items-center gap-3 lg:hidden">
              <img src="/favicon.svg" alt="" className="size-10" />
              <span className="font-display text-2xl font-extrabold tracking-tight text-[#111827]">
                Meal<span className="text-[#FF5A1F]">Flow</span>
              </span>
            </div>

            <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-[#FFF1EA] text-[#FF5A1F]">
              <ShieldCheck className="size-6" />
            </span>
            <h1 className="mt-5 font-display text-[2rem] leading-tight font-extrabold tracking-tight text-[#111827]">Welcome back 👋</h1>
            <p className="mt-1.5 text-sm text-[#6B7280]">Sign in with your canteen admin account.</p>

            <form onSubmit={handleSubmit} className="mt-8 space-y-5">
              <div className="space-y-2">
                <Label htmlFor="email" className="text-[#374151]">
                  Email
                </Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-[#9CA3AF]" />
                  <input
                    id="email"
                    type="email"
                    autoComplete="username"
                    placeholder="you@canteen.com"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={field}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="password" className="text-[#374151]">
                  Password
                </Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-[#9CA3AF]" />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Your password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`${field} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute top-1/2 right-2 flex size-9 -translate-y-1/2 items-center justify-center rounded-xl text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
                  </button>
                </div>
              </div>
              {error && (
                <p role="alert" className="rounded-2xl bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#B91C1C]">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="group flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#FF5A1F] text-[15px] font-bold text-white shadow-[0_12px_24px_-10px_rgba(255,90,31,0.8)] transition hover:bg-[#E5470F] disabled:opacity-60"
              >
                {submitting ? <Loader2 className="size-5 animate-spin" /> : null}
                Sign in
                {!submitting && <ArrowRight className="size-5 transition-transform group-hover:translate-x-0.5" />}
              </button>
            </form>

            <p className="mt-8 flex items-center gap-2 text-xs text-[#9CA3AF]">
              <span className="size-1.5 rounded-full bg-[#10B981]" />
              Secure sign-in. After 10 wrong tries, wait 15 minutes.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
