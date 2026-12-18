import { Construction } from "lucide-react";

// Placeholder for modules that are not built yet. Shows no fake data.
export default function ComingSoonPage({ title, milestone }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card py-20 text-center">
      <div className="mb-4 rounded-full bg-accent p-3 text-accent-foreground">
        <Construction className="size-6" />
      </div>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">This module is built in {milestone}.</p>
    </div>
  );
}
