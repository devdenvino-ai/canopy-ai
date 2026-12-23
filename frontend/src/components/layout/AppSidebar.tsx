import { Link, useRouterState } from "@tanstack/react-router";
import {
  GraduationCap,
  History,
  Moon,
  Network,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sun,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { OrgSnapshot } from "@/lib/types";
import { deptCoverage } from "@/lib/org-helpers";
import { useResetDemo } from "@/lib/queries";
import { useTheme } from "@/components/theme-provider";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

function CanopyMark() {
  return (
    <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground shadow-xs">
      <svg viewBox="0 0 24 24" fill="none" className="h-4.5 w-4.5">
        <path d="M12 3.5 4.5 8l7.5 4.5L19.5 8 12 3.5Z" fill="currentColor" opacity="0.95" />
        <path d="m4.5 12.2 7.5 4.4 7.5-4.4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" opacity="0.8" />
        <path d="m4.5 16.3 7.5 4.2 7.5-4.2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" opacity="0.55" />
      </svg>
    </div>
  );
}

const NAV_ITEMS: { to: string; label: string; icon: LucideIcon }[] = [
  { to: "/", label: "Organization", icon: Network },
  { to: "/members", label: "Members", icon: Users },
  { to: "/relationships", label: "Relationships", icon: Share2 },
  { to: "/mentors", label: "Mentors & Reviewers", icon: GraduationCap },
  { to: "/rules", label: "Proposal Rules", icon: SlidersHorizontal },
  { to: "/activity", label: "Activity Log", icon: History },
];

export function SidebarContent({
  snapshot,
  onNavigate,
}: {
  snapshot: OrgSnapshot;
  onNavigate?: () => void;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { resolvedTheme, toggleTheme } = useTheme();
  const resetMutation = useResetDemo();
  const attentionCount = snapshot.summary.openAssignments;

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      {/* Brand header */}
      <div className="flex h-16 items-center gap-2.5 border-b border-sidebar-border px-4">
        <CanopyMark />
        <div className="min-w-0 leading-tight">
          <p className="font-display text-[15px] font-bold tracking-tight text-foreground">Canopy</p>
          <p className="text-[10.5px] font-medium text-sidebar-muted">Enterprise Mentorship</p>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <p className="px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-sidebar-muted">
          Workspace
        </p>
        <nav className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                className={cn(
                  "group relative flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors",
                  active
                    ? "bg-sidebar-accent text-foreground font-semibold"
                    : "text-sidebar-muted hover:bg-sidebar-accent/60 hover:text-foreground",
                )}
              >
                {active && (
                  <span className="absolute left-0 top-1/2 h-4 w-[2.5px] -translate-y-1/2 rounded-full bg-primary" />
                )}
                <Icon className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "text-sidebar-muted group-hover:text-foreground")} />
                <span className="truncate">{item.label}</span>
                {item.to === "/" && attentionCount > 0 && (
                  <span className="ml-auto rounded bg-warning-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-warning">
                    {attentionCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Department policy quick links */}
        <p className="mt-6 px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-sidebar-muted">
          Departments
        </p>
        <div className="space-y-0.5">
          {snapshot.departments.map((dept) => {
            const cov = deptCoverage(snapshot, "mentor", dept.id);
            return (
              <Link
                key={dept.id}
                to="/rules"
                search={{ dept: dept.id, role: "mentor" }}
                onClick={onNavigate}
                className="group block rounded-md px-2.5 py-2 transition-colors hover:bg-sidebar-accent/60"
              >
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dept.color }} />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-sidebar-foreground group-hover:text-foreground">
                    {dept.name}
                  </span>
                  <span className="font-mono text-[10.5px] font-medium tabular-nums text-sidebar-muted">
                    {cov.pct}%
                  </span>
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${cov.pct}%`, backgroundColor: dept.color }}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Footer status & controls */}
      <div className="space-y-1 border-t border-sidebar-border p-3">
        <div className="flex items-center gap-2 px-2 py-1.5 text-[11px] font-medium text-sidebar-muted">
          <span className="h-2 w-2 rounded-full bg-primary" />
          <span className="truncate">PostgreSQL connected</span>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-[12.5px] font-medium text-sidebar-muted transition-colors hover:bg-sidebar-accent/70 hover:text-foreground"
        >
          {resolvedTheme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          <span>{resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}</span>
        </button>

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button
              type="button"
              className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-[12.5px] font-medium text-sidebar-muted transition-colors hover:bg-sidebar-accent/70 hover:text-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset demo data</span>
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Restore baseline seed data?</AlertDialogTitle>
              <AlertDialogDescription>
                This resets all departments, tribes, members, assignments, and policy rules in PostgreSQL back to the initial 56-person enterprise dataset.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction destructive onClick={() => resetMutation.mutate()}>
                Reset workspace
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

export function AppSidebar({ snapshot }: { snapshot: OrgSnapshot }) {
  return (
    <aside className="hidden h-full w-[252px] shrink-0 border-r border-sidebar-border md:block">
      <SidebarContent snapshot={snapshot} />
    </aside>
  );
}
