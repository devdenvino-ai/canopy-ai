import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Copy,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
} from "lucide-react";
import type { Role, RuleFactor, RuleItem, RuleMetric } from "@/lib/types";
import { deptCoverage, peopleInDept, personIssues, ruleSummary, tribeOf, weightOf } from "@/lib/org-helpers";
import {
  useAddRule,
  useAssignRole,
  useCopyRules,
  useDeleteRule,
  useOrgSnapshot,
  useReorderRules,
  useSimulateProposal,
  useUpdateRule,
} from "@/lib/queries";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Stepper } from "@/components/ui/stepper";
import { Switch } from "@/components/ui/switch";
import { LevelBadge, ScoreBars, SegmentedControl } from "@/components/shared/primitives";

interface RuleTemplate {
  key: string;
  label: string;
  kind: "score" | "constraint";
  desc: string;
  make: () => RuleMetric;
}

const TEMPLATES: RuleTemplate[] = [
  { key: "w-skill", label: "Skill overlap weight", kind: "score", desc: "Shared skills divided by member skills", make: () => ({ type: "score", factor: "skill", weight: 20 }) },
  { key: "w-location", label: "Location proximity weight", kind: "score", desc: "Full score when sharing a city", make: () => ({ type: "score", factor: "location", weight: 15 }) },
  { key: "w-level", label: "Level headroom weight", kind: "score", desc: "Peaks at the target level gap", make: () => ({ type: "score", factor: "level", weight: 20 }) },
  { key: "w-capacity", label: "Open capacity weight", kind: "score", desc: "Prefers holders with lighter load", make: () => ({ type: "score", factor: "capacity", weight: 20 }) },
  { key: "c-gap", label: "Minimum level gap", kind: "constraint", desc: "Candidate must sit N levels above", make: () => ({ type: "min-level-gap", gap: 1 }) },
  { key: "c-dept", label: "Same department only", kind: "constraint", desc: "Excludes cross-department candidates", make: () => ({ type: "same-department" }) },
  { key: "c-cap", label: "Max assignments cap", kind: "constraint", desc: "Skips holders already at capacity", make: () => ({ type: "max-assigns", max: 4 }) },
  { key: "c-skill", label: "Minimum shared skills", kind: "constraint", desc: "Requires N skills in common", make: () => ({ type: "min-shared-skills", min: 1 }) },
];

const FACTOR_META: Record<RuleFactor, { label: string; color: string }> = {
  skill: { label: "Skill", color: "#0D6E52" },
  level: { label: "Level", color: "#2563EB" },
  capacity: { label: "Capacity", color: "#0891B2" },
  location: { label: "Location", color: "#C2410C" },
};

function ruleMeta(item: RuleItem): { title: string; kind: "score" | "constraint" } {
  const m = item.metric;
  switch (m.type) {
    case "score":
      return { title: `${FACTOR_META[m.factor].label} weight`, kind: "score" };
    case "min-level-gap":
      return { title: "Minimum level gap", kind: "constraint" };
    case "same-department":
      return { title: "Same department only", kind: "constraint" };
    case "max-assigns":
      return { title: "Max assignments cap", kind: "constraint" };
    case "min-shared-skills":
      return { title: "Minimum shared skills", kind: "constraint" };
  }
}

function WeightBar({ items }: { items: RuleItem[] }) {
  const factors: RuleFactor[] = ["skill", "level", "capacity", "location"];
  const weights = factors.map((f) => ({ factor: f, w: weightOf(items, f) }));
  const total = weights.reduce((s, x) => s + x.w, 0);

  if (total === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border px-4 py-2.5 text-[12px] text-muted-foreground">
        No active scoring weights — all eligible candidates receive a flat baseline score.
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-border bg-card p-3.5">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-secondary">
        {weights.map(({ factor, w }) =>
          w > 0 ? (
            <div
              key={factor}
              className="h-full transition-all duration-300"
              style={{ width: `${(w / total) * 100}%`, backgroundColor: FACTOR_META[factor].color }}
            />
          ) : null,
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
        {weights.map(({ factor, w }) => (
          <span key={factor} className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: FACTOR_META[factor].color }} />
            <span className="font-medium text-foreground">{FACTOR_META[factor].label}</span>
            <span className="font-mono text-[11px] tabular-nums">{total > 0 ? Math.round((w / total) * 100) : 0}%</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function RuleRowEditor({
  item,
  index,
  total,
  deptId,
  onMove,
}: {
  item: RuleItem;
  index: number;
  total: number;
  deptId: string;
  onMove: (dir: -1 | 1) => void;
}) {
  const updateRule = useUpdateRule();
  const deleteRule = useDeleteRule();
  const meta = ruleMeta(item);
  const m = item.metric;
  const [localWeight, setLocalWeight] = useState(m.type === "score" ? m.weight : 0);

  useEffect(() => {
    if (m.type === "score") setLocalWeight(m.weight);
  }, [m]);

  const commitMetric = (metric: RuleMetric) => {
    updateRule.mutate({ deptId, ruleId: item.id, patch: { metric } });
  };

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-3 transition-opacity",
        !item.enabled && "opacity-55",
      )}
    >
      <div className="flex flex-col gap-0.5">
        <Button size="icon-xs" variant="ghost" disabled={index === 0} onClick={() => onMove(-1)} className="h-5 w-5" aria-label="Move rule up">
          <ArrowUp className="h-3 w-3" />
        </Button>
        <Button size="icon-xs" variant="ghost" disabled={index === total - 1} onClick={() => onMove(1)} className="h-5 w-5" aria-label="Move rule down">
          <ArrowDown className="h-3 w-3" />
        </Button>
      </div>

      <span
        className={cn(
          "grid h-7 w-7 shrink-0 place-items-center rounded-md font-mono text-[10.5px] font-bold",
          meta.kind === "score" ? "bg-primary-soft text-primary" : "bg-warning-soft text-warning",
        )}
      >
        {meta.kind === "score" ? "W" : "C"}
      </span>

      <div className="min-w-[180px] flex-1 space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="text-[13.5px] font-semibold text-foreground">{meta.title}</span>
          <Badge variant={meta.kind === "score" ? "default" : "warning"}>
            {meta.kind === "score" ? "Weight" : "Hard gate"}
          </Badge>
        </div>

        <div className="flex items-center gap-3">
          {m.type === "score" && (
            <>
              <div className="w-40 max-w-full">
                <Slider
                  value={[localWeight]}
                  max={100}
                  step={5}
                  onValueChange={(v) => setLocalWeight(v[0])}
                  onValueCommit={(v) => commitMetric({ ...m, weight: v[0] })}
                />
              </div>
              <span className="font-mono text-[12px] font-semibold tabular-nums text-primary">{localWeight} pts</span>
            </>
          )}

          {m.type === "min-level-gap" && (
            <SegmentedControl
              size="sm"
              value={String(m.gap) as "0" | "1" | "2" | "3"}
              onChange={(v) => commitMetric({ ...m, gap: Number(v) })}
              options={[
                { value: "0", label: "Any" },
                { value: "1", label: "+1" },
                { value: "2", label: "+2" },
                { value: "3", label: "+3" },
              ]}
            />
          )}

          {m.type === "max-assigns" && (
            <Stepper value={m.max} min={1} max={15} onChange={(val) => commitMetric({ ...m, max: val })} />
          )}

          {m.type === "min-shared-skills" && (
            <Stepper value={m.min} min={1} max={5} onChange={(val) => commitMetric({ ...m, min: val })} />
          )}

          {m.type === "same-department" && (
            <span className="text-[12px] text-muted-foreground">Binary gate — toggle switch to enforce</span>
          )}
        </div>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <Switch
          checked={item.enabled}
          onCheckedChange={(enabled) => updateRule.mutate({ deptId, ruleId: item.id, patch: { enabled } })}
        />
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={`Remove ${meta.title}`}
          className="text-muted-foreground hover:text-destructive"
          onClick={() => deleteRule.mutate({ deptId, ruleId: item.id })}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

export function RulesPage() {
  const { data: snapshot } = useOrgSnapshot();
  const navigate = useNavigate();
  const search = useSearch({ from: "/rules" });
  const addRule = useAddRule();
  const copyRules = useCopyRules();
  const reorderRules = useReorderRules();
  const assignRole = useAssignRole();

  const [railQ, setRailQ] = useState("");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);

  const role: Role = search.role ?? "mentor";
  const dept = snapshot?.departments.find((d) => d.id === search.dept) ?? snapshot?.departments[0];
  const deptMembers = useMemo(() => {
    if (!snapshot || !dept) return [];
    return peopleInDept(snapshot, dept.id).sort((a, b) => a.name.localeCompare(b.name));
  }, [snapshot, dept]);

  useEffect(() => {
    if (!deptMembers.length) {
      setPreviewId(null);
      return;
    }
    if (!previewId || !deptMembers.some((p) => p.id === previewId)) {
      const openGap = deptMembers.find((p) => personIssues(p).includes(role));
      setPreviewId(openGap?.id ?? deptMembers[0].id);
    }
  }, [dept?.id, role, deptMembers, previewId]);

  const simQuery = useSimulateProposal(previewId, role, null);

  if (!snapshot || !dept) return null;

  const items = dept.rules[role];
  const filteredDepts = snapshot.departments.filter((d) => d.name.toLowerCase().includes(railQ.trim().toLowerCase()));
  const previewPerson = deptMembers.find((p) => p.id === previewId);

  const handleMove = (idx: number, dir: -1 | 1) => {
    const next = items.slice();
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    reorderRules.mutate({ deptId: dept.id, role, ruleIds: next.map((r) => r.id) });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] animate-panel">
      {/* Left department rail */}
      <Card className="flex h-fit flex-col overflow-hidden lg:sticky lg:top-20">
        <div className="border-b border-border p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={railQ}
              onChange={(e) => setRailQ(e.target.value)}
              placeholder="Find department…"
              className="h-8 pl-8 text-[12.5px]"
            />
          </div>
        </div>
        <div className="space-y-0.5 p-2">
          {filteredDepts.map((d) => {
            const cov = deptCoverage(snapshot, "mentor", d.id);
            const active = d.id === dept.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => navigate({ to: "/rules", search: { dept: d.id, role } })}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors",
                  active ? "bg-primary-soft text-primary" : "hover:bg-secondary",
                )}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.color }} />
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-[13px] font-semibold", active ? "text-primary" : "text-foreground")}>
                    {d.name}
                  </p>
                  <p className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                    {d.rules[role].length} rules · {cov.pct}% covered
                  </p>
                </div>
                <ChevronRight className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground", active && "text-primary")} />
              </button>
            );
          })}
        </div>
      </Card>

      {/* Right editor + simulator */}
      <div className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: dept.color }} />
            <h2 className="font-display text-lg font-semibold tracking-tight text-foreground">{dept.name}</h2>
            <Badge variant="neutral" className="hidden sm:inline-flex">{ruleSummary(items, role)}</Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Popover open={copyOpen} onOpenChange={setCopyOpen}>
              <PopoverTrigger asChild>
                <Button size="sm" variant="outline">
                  <Copy className="h-3.5 w-3.5" /> Copy from…
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-60 p-1.5">
                <p className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Copy {role} rules from
                </p>
                {snapshot.departments
                  .filter((d) => d.id !== dept.id)
                  .map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        copyRules.mutate({ deptId: dept.id, fromDeptId: d.id, role });
                        setCopyOpen(false);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium hover:bg-secondary"
                    >
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: d.color }} />
                      {d.name}
                    </button>
                  ))}
              </PopoverContent>
            </Popover>

            <SegmentedControl
              value={role}
              onChange={(r) => navigate({ to: "/rules", search: { dept: dept.id, role: r } })}
              options={[
                { value: "mentor", label: "Mentor" },
                { value: "reviewer", label: "Reviewer" },
              ]}
            />
          </div>
        </div>

        <WeightBar items={items} />

        {/* Rule stack */}
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
            <div>
              <CardTitle>Policy rule stack</CardTitle>
              <CardDescription>
                Weights rank eligible candidates; hard gates filter them (waived automatically if nobody qualifies).
              </CardDescription>
            </div>
            <Popover open={addOpen} onOpenChange={setAddOpen}>
              <PopoverTrigger asChild>
                <Button size="sm">
                  <Plus className="h-3.5 w-3.5" /> Add rule
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-1.5">
                <p className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Add {role} rule
                </p>
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.key}
                    type="button"
                    onClick={() => {
                      addRule.mutate({ deptId: dept.id, role, metric: tpl.make() });
                      setAddOpen(false);
                    }}
                    className="flex w-full cursor-pointer items-start gap-2.5 rounded-md px-2 py-2 text-left hover:bg-secondary"
                  >
                    <span
                      className={cn(
                        "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded font-mono text-[10px] font-bold",
                        tpl.kind === "score" ? "bg-primary-soft text-primary" : "bg-warning-soft text-warning",
                      )}
                    >
                      {tpl.kind === "score" ? "W" : "C"}
                    </span>
                    <div>
                      <p className="text-[12.5px] font-semibold text-foreground">{tpl.label}</p>
                      <p className="text-[11px] text-muted-foreground">{tpl.desc}</p>
                    </div>
                  </button>
                ))}
              </PopoverContent>
            </Popover>
          </CardHeader>
          <CardContent className="space-y-2">
            {items.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
                No rules configured yet — add a scoring weight or hard gate above.
              </div>
            ) : (
              items.map((item, idx) => (
                <RuleRowEditor
                  key={item.id}
                  item={item}
                  index={idx}
                  total={items.length}
                  deptId={dept.id}
                  onMove={(dir) => handleMove(idx, dir)}
                />
              ))
            )}
          </CardContent>
        </Card>

        {/* Live proposal simulator */}
        <Card>
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" /> Live proposal simulator
              </CardTitle>
              <CardDescription>Computed in real time by the FastAPI scoring engine against PostgreSQL.</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Select value={previewId ?? ""} onValueChange={setPreviewId}>
                <SelectTrigger className="w-56">
                  <SelectValue placeholder="Select member" />
                </SelectTrigger>
                <SelectContent>
                  {deptMembers.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} · L{p.level}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {simQuery.data?.relaxedAll && (
              <div className="flex items-center gap-2 rounded-lg border border-warning/25 bg-warning-soft/70 px-3 py-2 text-[12px] font-medium text-warning">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Hard constraints were relaxed to surface the closest eligible candidates.
              </div>
            )}

            {simQuery.isLoading ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-16 w-full rounded-lg" />
                ))}
              </div>
            ) : !previewPerson ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Add members to this department to simulate proposals.</p>
            ) : (simQuery.data?.top.length ?? 0) === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No active {role}s available to rank.</p>
            ) : (
              simQuery.data?.top.slice(0, 5).map((cand, idx) => {
                const isCurrent = (role === "mentor" ? previewPerson.mentorId : previewPerson.reviewerId) === cand.person.id;
                return (
                  <div
                    key={cand.person.id}
                    className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3"
                  >
                    <span className="w-4 text-center font-mono text-[11px] font-medium text-muted-foreground">{idx + 1}</span>
                    <Avatar name={cand.person.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-semibold">{cand.person.name}</span>
                        <LevelBadge level={cand.person.level} />
                        {cand.relaxed.length > 0 && <Badge variant="warning">relaxed</Badge>}
                      </div>
                      <p className="truncate text-[11.5px] text-muted-foreground">
                        {tribeOf(snapshot, cand.person)?.name} · {cand.person.location} · {cand.load}/{cand.max} load
                      </p>
                    </div>
                    <ScoreBars parts={cand.parts} />
                    <div className="w-11 text-center">
                      <p className="font-mono text-base font-semibold tabular-nums text-primary">{cand.score}</p>
                      <p className="text-[9.5px] uppercase tracking-wider text-muted-foreground">match</p>
                    </div>
                    {isCurrent ? (
                      <Badge variant="solid">Current</Badge>
                    ) : (
                      <Button
                        size="xs"
                        variant="soft"
                        disabled={assignRole.isPending}
                        onClick={() => assignRole.mutate({ personId: previewPerson.id, role, targetId: cand.person.id })}
                      >
                        <UserPlus className="h-3 w-3" /> Assign
                      </Button>
                    )}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
