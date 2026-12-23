import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  Layers,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import {
  attentionList,
  deptCoverage,
  deptOf,
  personById,
  personIssues,
  tribeOf,
} from "@/lib/org-helpers";
import { useOrgSnapshot } from "@/lib/queries";
import { useUIState } from "@/lib/ui-state";
import type { Person, Role } from "@/lib/types";
import { cn, firstName, timeAgo } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  CoverageRing,
  LevelBadge,
  RelationChip,
  SegmentedControl,
  SkillRow,
  StatCard,
  StatusBadge,
} from "@/components/shared/primitives";

export function OrganizationPage() {
  const { data: snapshot } = useOrgSnapshot();
  const { openPerson, openAutoMatch, setCreateDeptOpen, openCreateTribe } = useUIState();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<"all" | "gaps">("all");

  if (!snapshot) return null;

  const isExpanded = (id: string) => expanded[id] !== false;
  const toggle = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !isExpanded(id) }));

  const attention = attentionList(snapshot);
  const { summary } = snapshot;
  const needle = q.trim().toLowerCase();
  const filtering = mode === "gaps" || needle.length > 0;

  const matches = (p: Person) => {
    if (mode === "gaps" && personIssues(p).length === 0) return false;
    if (!needle) return true;
    const tribe = tribeOf(snapshot, p);
    const dept = deptOf(snapshot, p);
    return [p.name, p.location, tribe?.name ?? "", dept?.name ?? "", ...p.skills].some((s) =>
      s.toLowerCase().includes(needle),
    );
  };

  const tree = useMemo(
    () =>
      snapshot.departments.map((dept) => {
        const deptTribes = snapshot.tribes
          .filter((t) => t.departmentId === dept.id)
          .map((tribe) => ({
            tribe,
            allMembers: snapshot.people.filter((p) => p.tribeId === tribe.id),
            visible: snapshot.people.filter((p) => p.tribeId === tribe.id && matches(p)),
          }))
          .filter((t) => !filtering || t.visible.length > 0);
        const total = deptTribes.reduce((acc, t) => acc + t.allMembers.length, 0);
        const allInDept = snapshot.people.filter((p) =>
          snapshot.tribes.some((t) => t.id === p.tribeId && t.departmentId === dept.id),
        );
        const gaps = allInDept.filter((p) => personIssues(p).length > 0).length;
        return {
          dept,
          tribes: deptTribes,
          total: allInDept.length || total,
          gaps,
          cov: deptCoverage(snapshot, "mentor", dept.id),
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapshot, q, mode],
  );

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    snapshot.departments.forEach((d) => (next[d.id] = true));
    snapshot.tribes.forEach((t) => (next[t.id] = true));
    setExpanded(next);
  };
  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    snapshot.departments.forEach((d) => (next[d.id] = false));
    snapshot.tribes.forEach((t) => (next[t.id] = false));
    setExpanded(next);
  };

  return (
    <div className="space-y-6 animate-panel">
      {/* Header action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          <Badge variant="secondary">{summary.totalDepartments} departments</Badge>
          <span className="text-border">/</span>
          <Badge variant="neutral">{summary.totalTribes} tribes</Badge>
          <span className="text-border">/</span>
          <Badge variant="neutral">{summary.totalPeople} people</Badge>
          <span className="hidden text-border sm:inline">·</span>
          <span className="hidden sm:inline">
            <strong className="font-semibold text-foreground">{summary.activeMentors}</strong> mentors &{" "}
            <strong className="font-semibold text-foreground">{summary.activeReviewers}</strong> reviewers active
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setCreateDeptOpen(true)}>
            <Building2 className="h-3.5 w-3.5" /> New department
          </Button>
          <Button size="sm" variant="outline" onClick={() => openCreateTribe()}>
            <Layers className="h-3.5 w-3.5" /> New tribe
          </Button>
          {summary.openAssignments > 0 && (
            <Button size="sm" onClick={() => openAutoMatch()}>
              <Sparkles className="h-3.5 w-3.5" /> Auto-Match ({summary.openAssignments})
            </Button>
          )}
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total People"
          value={summary.totalPeople}
          sub={`${summary.totalDepartments} departments · ${summary.totalTribes} tribes`}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          label="Active Mentors"
          value={summary.activeMentors}
          sub={`${summary.avgMentorLoad} avg load · ${summary.activeReviewers} reviewers`}
          icon={<GraduationCap className="h-4 w-4" />}
        />
        <StatCard
          label="Mentor Coverage"
          value={`${summary.mentorCoverage.pct}%`}
          sub={`${summary.mentorCoverage.covered}/${summary.mentorCoverage.eligible} eligible · Reviewers ${summary.reviewerCoverage.pct}%`}
          icon={<ShieldCheck className="h-4 w-4" />}
          tone={summary.mentorCoverage.pct >= 90 ? "primary" : "default"}
        />
        <StatCard
          label="Open Assignments"
          value={summary.openAssignments}
          sub={`${summary.mentorGaps} mentor · ${summary.reviewerGaps} reviewer gaps`}
          icon={<AlertCircle className="h-4 w-4" />}
          tone={summary.openAssignments > 0 ? "warning" : "primary"}
        />
      </div>

      {/* Main 2-column content */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_324px]">
        {/* Left: Organization hierarchy tree */}
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
            <div className="relative min-w-[160px] max-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Filter people, skills…"
                className="h-8 pl-8 text-[13px]"
              />
            </div>

            <SegmentedControl
              size="sm"
              value={mode}
              onChange={setMode}
              options={[
                { value: "all", label: "Everyone" },
                { value: "gaps", label: attention.length ? `Open (${attention.length})` : "Open" },
              ]}
            />

            <div className="ml-auto flex shrink-0 items-center gap-1">
              <Button size="xs" variant="ghost" onClick={expandAll}>Expand all</Button>
              <Button size="xs" variant="ghost" onClick={collapseAll}>Collapse all</Button>
            </div>
          </div>

          <div className="divide-y divide-border/70">
            {tree.map(({ dept, tribes, total, gaps, cov }) => {
              const deptOpen = filtering || isExpanded(dept.id);
              return (
                <div key={dept.id} className="px-2 py-1.5">
                  <div className="flex items-center gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-secondary/60">
                    <button
                      type="button"
                      onClick={() => toggle(dept.id)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                    >
                      <ChevronRight
                        className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150", deptOpen && "rotate-90")}
                      />
                      <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: dept.color }} />
                      <span className="font-display text-[14.5px] font-semibold text-foreground">{dept.name}</span>
                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{total}</span>
                    </button>

                    <div className="flex items-center gap-2">
                      {gaps > 0 && <Badge variant="warning">{gaps} open</Badge>}
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        title={`Add tribe to ${dept.name}`}
                        onClick={() => openCreateTribe(dept.id)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                      <CoverageRing pct={cov.pct} size={28} stroke={3.5} showLabel={false} />
                      <span className="w-8 text-right font-mono text-[11px] font-medium tabular-nums text-muted-foreground">
                        {cov.pct}%
                      </span>
                    </div>
                  </div>

                  {deptOpen && (
                    <div className="ml-5 space-y-1 border-l border-border pb-2 pl-3 pt-0.5">
                      {tribes.length === 0 && (
                        <p className="px-2 py-2 text-xs text-muted-foreground">No tribes or members match the current filter.</p>
                      )}
                      {tribes.map(({ tribe, allMembers, visible }) => {
                        const tribeOpen = filtering || isExpanded(tribe.id);
                        const lead = personById(snapshot, tribe.leadId);
                        const tribeGaps = allMembers.filter((p) => personIssues(p).length > 0).length;
                        return (
                          <div key={tribe.id}>
                            <button
                              type="button"
                              onClick={() => toggle(tribe.id)}
                              className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-secondary/60"
                            >
                              <ChevronRight
                                className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150", tribeOpen && "rotate-90")}
                              />
                              <span className="text-[13px] font-semibold text-foreground">{tribe.name}</span>
                              {lead && (
                                <span className="hidden text-[11.5px] text-muted-foreground sm:inline">
                                  Lead: {firstName(lead.name)}
                                </span>
                              )}
                              <div className="ml-auto flex items-center gap-1.5">
                                {tribeGaps > 0 ? (
                                  <Badge variant="warning">{tribeGaps} gap{tribeGaps > 1 ? "s" : ""}</Badge>
                                ) : (
                                  <Badge variant="default" className="hidden sm:inline-flex">
                                    <CheckCircle2 className="h-3 w-3" /> covered
                                  </Badge>
                                )}
                                <span className="w-6 text-right font-mono text-[11px] tabular-nums text-muted-foreground">
                                  {allMembers.length}
                                </span>
                              </div>
                            </button>

                            {tribeOpen && (
                              <div className="ml-4 space-y-0.5 border-l border-border/70 py-1 pl-2.5">
                                {visible.map((person) => {
                                  const issues = personIssues(person);
                                  const mentor = personById(snapshot, person.mentorId);
                                  const reviewer = personById(snapshot, person.reviewerId);
                                  return (
                                    <div
                                      key={person.id}
                                      className="flex flex-wrap items-center gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-secondary/50 sm:flex-nowrap"
                                    >
                                      <Avatar name={person.name} size="sm" />
                                      <div className="flex min-w-[140px] flex-1 items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => openPerson(person.id)}
                                          className="cursor-pointer truncate text-left text-[13px] font-medium text-foreground hover:text-primary"
                                        >
                                          {person.name}
                                        </button>
                                        <LevelBadge level={person.level} className="shrink-0" />
                                      </div>
                                      <div className="hidden w-[160px] shrink-0 2xl:block">
                                        <SkillRow skills={person.skills} max={2} />
                                      </div>
                                      <div className="flex shrink-0 items-center gap-1.5">
                                        <RelationChip
                                          assigned={mentor}
                                          role="mentor"
                                          optional={person.level === 5}
                                          onClick={() => openPerson(person.id, "mentor")}
                                        />
                                        <RelationChip
                                          assigned={reviewer}
                                          role="reviewer"
                                          onClick={() => openPerson(person.id, "reviewer")}
                                        />
                                      </div>
                                      <div className="hidden shrink-0 justify-end 2xl:flex">
                                        <StatusBadge issues={issues} />
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        {/* Right rail */}
        <div className="space-y-5">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 border-b border-border pb-3">
              <CardTitle>Needs attention</CardTitle>
              {attention.length > 0 ? (
                <Badge variant="warning">{attention.length}</Badge>
              ) : (
                <Badge variant="default">
                  <CheckCircle2 className="h-3 w-3" /> All clear
                </Badge>
              )}
            </CardHeader>
            <CardContent className="max-h-[360px] space-y-1.5 overflow-y-auto p-3">
              {attention.length === 0 ? (
                <div className="py-8 text-center">
                  <CheckCircle2 className="mx-auto h-6 w-6 text-primary" />
                  <p className="mt-2 text-sm font-semibold">Everyone is covered</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">All eligible members have mentor and reviewer coverage.</p>
                </div>
              ) : (
                attention.map(({ person, needs }) => (
                  <div
                    key={person.id}
                    className="flex items-center gap-2.5 rounded-lg border border-transparent px-2 py-2 transition-colors hover:border-border hover:bg-secondary/50"
                  >
                    <Avatar name={person.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => openPerson(person.id, needs[0])}
                        className="block max-w-full cursor-pointer truncate text-left text-[13px] font-semibold text-foreground hover:text-primary"
                      >
                        {person.name}
                      </button>
                      <p className="truncate text-[11.5px] text-muted-foreground">
                        {tribeOf(snapshot, person)?.name} · L{person.level}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {needs.map((role: Role) => (
                        <Button
                          key={role}
                          size="xs"
                          variant={role === "mentor" ? "warning" : "outline"}
                          onClick={() => openPerson(person.id, role)}
                        >
                          {role === "mentor" ? "Mentor" : "Reviewer"}
                        </Button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 border-b border-border pb-3">
              <CardTitle>Recent activity</CardTitle>
              <Link
                to="/activity"
                className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
              >
                View all <ArrowRight className="h-3 w-3" />
              </Link>
            </CardHeader>
            <CardContent className="space-y-3 p-4">
              {snapshot.activity.slice(0, 8).map((entry) => (
                <div key={entry.id} className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                      entry.tone === "success"
                        ? "bg-primary"
                        : entry.tone === "warn"
                          ? "bg-warning"
                          : "bg-sky-500",
                    )}
                  />
                  <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-foreground/90">{entry.text}</p>
                  <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">{timeAgo(entry.createdAt)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
