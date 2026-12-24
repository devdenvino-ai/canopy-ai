import { useNavigate, useRouterState } from "@tanstack/react-router";
import { AlertCircle, Menu, Plus, Search, Sparkles } from "lucide-react";
import type { OrgSnapshot } from "@/lib/types";
import { useUIState } from "@/lib/ui-state";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tip } from "@/components/ui/tooltip";
import { CoverageRing } from "@/components/shared/primitives";

const PAGE_META: Record<string, { title: string; subtitle: string }> = {
  "/": {
    title: "Organization",
    subtitle: "Department & tribe hierarchy with live coverage.",
  },
  "/members": {
    title: "Members",
    subtitle: "Filterable directory and interactive org graph.",
  },
  "/relationships": {
    title: "Relationships",
    subtitle: "Mentor & reviewer links with live capacity.",
  },
  "/mentors": {
    title: "Mentors & Reviewers",
    subtitle: "Pool utilization, caps, and suggested activations.",
  },
  "/rules": {
    title: "Proposal Rules",
    subtitle: "Scoring weights, hard gates, and live simulation.",
  },
  "/activity": {
    title: "Activity Log",
    subtitle: "Filterable workspace audit trail in PostgreSQL.",
  },
};

export function Topbar({
  snapshot,
  onOpenMobileMenu,
}: {
  snapshot: OrgSnapshot;
  onOpenMobileMenu: () => void;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const { setCommandOpen, setAddMemberOpen, openCopilot } = useUIState();

  const meta =
    Object.entries(PAGE_META).find(([key]) => (key === "/" ? pathname === "/" : pathname.startsWith(key)))?.[1] ??
    PAGE_META["/"];

  const { mentorCoverage, openAssignments } = snapshot.summary;

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-card/90 px-4 backdrop-blur-sm sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Button size="icon-sm" variant="ghost" className="md:hidden" onClick={onOpenMobileMenu} aria-label="Open navigation">
          <Menu className="h-4 w-4" />
        </Button>
        <div className="min-w-0">
          <h1 className="truncate font-display text-[17px] font-semibold tracking-tight text-foreground sm:text-lg">
            {meta.title}
          </h1>
          <p className="hidden truncate text-[12px] text-muted-foreground sm:block">{meta.subtitle}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          className="flex h-9 w-9 cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-background text-[13px] text-muted-foreground transition-colors hover:border-input hover:text-foreground sm:w-44 sm:justify-start sm:px-3 xl:w-56"
          aria-label="Open command palette"
        >
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden flex-1 text-left sm:inline">Search…</span>
          <kbd className="hidden rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground sm:inline">
            ⌘K
          </kbd>
        </button>

        <Button size="sm" variant="soft" onClick={() => openCopilot()} className="px-2.5">
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">AI Copilot</span>
        </Button>

        <Separator orientation="vertical" className="hidden h-6 xl:block" />

        <Tip label={`Mentor coverage: ${mentorCoverage.covered} of ${mentorCoverage.eligible} eligible`}>
          <button
            type="button"
            onClick={() => navigate({ to: "/" })}
            className="hidden cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-secondary xl:flex"
          >
            <CoverageRing pct={mentorCoverage.pct} size={32} stroke={3.5} showLabel={false} />
            <div className="text-left leading-tight">
              <p className="font-mono text-[12px] font-semibold tabular-nums text-foreground">{mentorCoverage.pct}%</p>
              <p className="text-[10px] text-muted-foreground">Coverage</p>
            </div>
          </button>
        </Tip>

        {openAssignments > 0 && (
          <Button
            size="sm"
            variant="warning"
            className="hidden sm:inline-flex"
            onClick={() => navigate({ to: "/members", search: { status: "gaps" } })}
          >
            <AlertCircle className="h-3.5 w-3.5" />
            <span className="tabular-nums">{openAssignments} open</span>
          </Button>
        )}

        <Button size="sm" onClick={() => setAddMemberOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Add member</span>
        </Button>
      </div>
    </header>
  );
}
