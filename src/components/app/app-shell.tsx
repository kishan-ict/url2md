"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Blocks,
  Boxes,
  FileCode2,
  FileText,
  Gauge,
  LayoutDashboard,
  Menu,
  Palette,
  Plus,
  ScanSearch,
  Settings,
  Share2,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const navigation = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/projects/new", label: "New analysis", icon: Plus },
];

const projectNavigation = [
  { segment: "", label: "Overview", icon: Gauge },
  { segment: "progress", label: "Progress", icon: Zap },
  { segment: "sitemap", label: "Sitemap", icon: Share2 },
  { segment: "design-system", label: "Design system", icon: Palette },
  { segment: "components", label: "Components", icon: Blocks },
  { segment: "assets", label: "Assets", icon: Boxes },
  { segment: "interactions", label: "Interactions", icon: Sparkles },
  { segment: "docs", label: "Documentation", icon: FileCode2 },
  { segment: "export", label: "Export", icon: FileText },
];

function NavItem({
  href,
  label,
  icon: Icon,
  active,
  onClick,
}: {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={cn(
        "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors",
        active
          ? "bg-elevated text-ink"
          : "text-muted hover:bg-elevated/70 hover:text-ink",
      )}
    >
      <Icon className={cn("size-4", active ? "text-accent" : "text-faint")} />
      {label}
    </Link>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-1">
      <span className="flex size-7 items-center justify-center rounded border border-line bg-elevated text-accent">
        <ScanSearch className="size-4" />
      </span>
      <div>
        <div className="text-[13.5px] font-semibold tracking-tight">Sitecraft Intel</div>
        <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-faint">local instance</div>
      </div>
    </Link>
  );
}

function SidebarContent({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  const projectMatch = pathname.match(/^\/projects\/([^/]+)(?:\/(.*))?$/);
  const projectId = projectMatch && projectMatch[1] !== "new" ? projectMatch[1] : null;
  const projectSegment = projectMatch?.[2]?.split("/")[0] ?? "";

  return (
    <div className="flex h-full flex-col">
      <div className="px-3 py-4">
        <Brand />
      </div>
      <div className="flex-1 space-y-6 overflow-y-auto px-3 pb-4">
        <div>
          <div className="mb-1.5 px-2.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-faint">Workspace</div>
          <nav className="space-y-0.5">
            {navigation.map((item) => (
              <NavItem
                key={item.href}
                {...item}
                onClick={onNavigate}
                active={
                  item.href === "/dashboard"
                    ? pathname === "/dashboard"
                    : pathname === item.href
                }
              />
            ))}
          </nav>
        </div>

        {projectId ? (
          <div>
            <div className="mb-1.5 px-2.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-faint">Project</div>
            <nav className="space-y-0.5">
              {projectNavigation.map((item) => (
                <NavItem
                  key={item.segment}
                  href={`/projects/${projectId}${item.segment ? `/${item.segment}` : ""}`}
                  label={item.label}
                  icon={item.icon}
                  onClick={onNavigate}
                  active={projectSegment === item.segment}
                />
              ))}
            </nav>
          </div>
        ) : null}

        <div>
          <div className="mb-1.5 px-2.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-faint">System</div>
          <nav className="space-y-0.5">
            <NavItem
              href="/settings"
              label="Settings"
              icon={Settings}
              onClick={onNavigate}
              active={pathname === "/settings"}
            />
          </nav>
        </div>
      </div>
      <div className="border-t border-line p-3">
        <div className="flex items-center justify-between rounded-md bg-elevated/60 px-2.5 py-2 text-[11px]">
          <span className="flex items-center gap-1.5 text-muted">
            <span className="size-1.5 rounded-full bg-success" />
            Local only
          </span>
          <span className="font-mono text-faint">v1.0.0</span>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const current =
    [...navigation, { href: "/settings", label: "Settings", icon: Settings }].find((item) =>
      item.href === "/dashboard"
        ? pathname === item.href
        : pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`)),
    ) ?? null;

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-line bg-panel lg:block">
        <SidebarContent pathname={pathname} />
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-bg/90 px-4 backdrop-blur lg:hidden">
        <Brand />
        <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label="Open navigation">
          <Menu className="size-5" />
        </Button>
      </header>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/70"
            onClick={() => setOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-64 border-r border-line bg-panel">
            <div className="absolute right-2 top-3">
              <Button variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="Close navigation">
                <X className="size-4" />
              </Button>
            </div>
            <SidebarContent pathname={pathname} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      ) : null}

      <div className="lg:pl-60">
        <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mb-5 hidden items-center gap-2 text-[11px] text-faint lg:flex">
            <span className="font-mono uppercase tracking-[0.14em]">Sitecraft</span>
            <span className="text-line-strong">/</span>
            <span>{current?.label ?? "Workspace"}</span>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
