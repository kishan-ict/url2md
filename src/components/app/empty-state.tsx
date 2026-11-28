import { Radar } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon = Radar,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[12px] border border-dashed border-line bg-panel/40 px-6 py-14 text-center",
        className,
      )}
    >
      <div className="mb-3 rounded-lg border border-line bg-elevated p-2.5 text-faint">
        <Icon className="size-5" />
      </div>
      <h3 className="text-sm font-medium text-ink">{title}</h3>
      {description ? <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
