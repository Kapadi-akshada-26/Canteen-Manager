import { useState } from "react";
import { Coffee, Cookie, EggFried, Soup, UtensilsCrossed } from "lucide-react";
import { photoUrl } from "@/lib/photo";
import { cn } from "@/lib/utils";

// Each category has its own warm colour tile and icon, shown when an item has no photo.
const STYLES = {
  BREAKFAST: { icon: EggFried, className: "from-amber-100 via-orange-50 to-yellow-50 text-amber-600" },
  TEA: { icon: Coffee, className: "from-orange-100 via-amber-50 to-stone-50 text-orange-700" },
  LUNCH: { icon: Soup, className: "from-rose-100 via-orange-50 to-amber-50 text-[#E5470F]" },
  EVENING_SNACKS: { icon: Cookie, className: "from-yellow-100 via-amber-50 to-orange-50 text-yellow-700" },
  OTHERS: { icon: UtensilsCrossed, className: "from-emerald-100 via-teal-50 to-white text-emerald-700" },
};

// `src` is a photo that is not saved yet; `imageKey` is a saved one.
export function FoodVisual({ category, imageKey, src = imageKey && photoUrl(imageKey), className, iconClassName }) {
  const [failed, setFailed] = useState(null);
  const { icon: Icon, className: tone } = STYLES[category] ?? STYLES.OTHERS;
  return (
    <div className={cn("relative flex items-center justify-center overflow-hidden bg-gradient-to-br", tone, className)}>
      <div className="absolute -right-6 -bottom-8 size-28 rounded-full bg-white/50" />
      <div className="absolute -top-6 -left-4 size-16 rounded-full bg-white/40" />
      <Icon className={cn("relative size-12 drop-shadow-sm", iconClassName)} strokeWidth={1.6} />
      {src && src !== failed && (
        <img src={src} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" onError={() => setFailed(src)} />
      )}
    </div>
  );
}
