import { Badge } from "@/components/ui/badge";

const STATUS: Record<string, { label: string; variant: "default" | "accent" | "success" | "warning" | "danger" | "info" }> = {
  draft: { label: "Draft", variant: "default" },
  queued: { label: "Queued", variant: "info" },
  running: { label: "Running", variant: "accent" },
  analyzing: { label: "Analysing", variant: "accent" },
  pausing: { label: "Pausing", variant: "warning" },
  cancelling: { label: "Cancelling", variant: "warning" },
  paused: { label: "Paused", variant: "warning" },
  completed: { label: "Completed", variant: "success" },
  complete: { label: "Completed", variant: "success" },
  failed: { label: "Failed", variant: "danger" },
  cancelled: { label: "Cancelled", variant: "default" },
  analyzed: { label: "Analysed", variant: "success" },
  failed_page: { label: "Failed", variant: "danger" },
  skipped: { label: "Skipped", variant: "warning" },
  discovered: { label: "Discovered", variant: "default" },
  ready: { label: "Ready", variant: "success" },
  unavailable: { label: "AI unavailable", variant: "warning" },
  "not-requested": { label: "AI off", variant: "default" },
};

export function StatusBadge({ status, label }: { status: string | null | undefined; label?: string }) {
  const entry = STATUS[status ?? ""] ?? { label: status ?? "Unknown", variant: "default" as const };
  return (
    <Badge variant={entry.variant}>
      <span className="size-1.5 rounded-full bg-current opacity-80" />
      {label ?? entry.label}
    </Badge>
  );
}
