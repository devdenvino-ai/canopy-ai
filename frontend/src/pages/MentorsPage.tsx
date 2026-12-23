import { useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from "recharts";
import { Search, Sparkles, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import type { OrgSnapshot, Person, Role } from "@/lib/types";
import {
  deptOf,
  loadOf,
  maxAssignsOf,
  menteesOf,
  mentorSuggestions,
  peopleInDept,
  tribeOf,
} from "@/lib/org-helpers";
import { useOrgSnapshot, useToggleRole } from "@/lib/queries";
import { useUIState } from "@/lib/ui-state";
import { cn, firstName } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tip } from "@/components/ui/tooltip";
import { LevelBadge, SkillRow, StatCard } from "@/components/shared/primitives";

function HolderPoolCard({
  snapshot,
  person,
  role,
}: {
  snapshot: OrgSnapshot;
  person: Person;
  role: Role;
}) {
  const { openPerson } = useUIState();
  const toggleRole = useToggleRole();
  const dept = deptOf(snapshot, person);
  const tribe = tribeOf(snapshot, person);
  const load = loadOf(snapshot, person.id, role);
  const cap = maxAssignsOf(snapshot, person, role);
  const linked = menteesOf(snapshot, person.id, role);
  const pct = Math.min(100, Math.round((load / Math.max(1, cap)) * 100));
  const full = load >= cap;
  const active = role === "mentor" ? person.isMentor : person.isReviewer;

  const handleToggle = (checked: boolean) => {
    if (!checked && load > 0) {
      toast.error(
        `${person.name} still carries ${load} active ${role === "mentor" ? "mentee" : "review"}${load > 1 ? "s" : ""}`,
        { description: "Reassign them first before deactivating." },
      );
      return;
    }
    toggleRole.mutate({ personId: person.id, role });
  };

  return (
    <Card className="flex flex-col overflow-hidden transition-colors hover:border-input">
      <div className="flex-1 p-4">
        <div className="flex items-start gap-3">
          <Avatar name={person.name} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openPerson(person.id, "profile")}
                className="cursor-pointer truncate text-left text-[13.5px] font-semibold text-foreground hover:text-primary"
              >
                {person.name}
              </button>
              <LevelBadge level={person.level} />
            </div>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-muted-foreground">
              {dept && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: dept.color }} />}
              {tribe?.name} · {person.location}
            </p>
          </div>
          {full && <Badge variant="destructive">Full</Badge>}
        </div>

        <div className="mt-3">
          <SkillRow skills={person.skills} max={4} />
        </div>

        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="font-medium text-muted-foreground">
              {role === "mentor" ? "Mentee capacity" : "Review capacity"}
            </span>
            <span
              className={cn(
                "font-mono font-semibold tabular-nums",
                full ? "text-destructive" : "text-foreground",
              )}
            >
              {load}/{cap}
            </span>
          </div>
          <Progress
            value={pct}
            indicatorClassName={full ? "bg-destructive" : pct >= 75 ? "bg-warning" : "bg-primary"}
          />
        </div>

        <div className="mt-3.5 flex min-h-7 flex-wrap items-center gap-1">
          {linked.length === 0 ? (
            <span className="text-[12px] text-muted-foreground">
              No active {role === "mentor" ? "mentees" : "reviews"} yet
            </span>
          ) : (
            linked.map((m) => (
              <Tip key={m.id} label={`${m.name} · L${m.level}`}>
                <button
                  type="button"
                  onClick={() => openPerson(m.id, role)}
                  className="cursor-pointer rounded-full transition-transform hover:-translate-y-0.5"
                >
                  <Avatar name={m.name} size="sm" />
                </button>
              </Tip>
            ))
          )}
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-border bg-secondary/40 px-4 py-2.5">
        <span className="text-[12px] font-medium text-muted-foreground">
          {role === "mentor" ? "Accepting mentees" : "Accepting reviews"}
        </span>
        <Switch checked={active} disabled={toggleRole.isPending} onCheckedChange={handleToggle} />
      </div>
    </Card>
  );
}

export function MentorsPage() {
  const { data: snapshot } = useOrgSnapshot();
  const toggleRole = useToggleRole();
  const navigate = useNavigate();
  const search = useSearch({ from: "/mentors" });
  const role: Role = search.role ?? "mentor";
  const [deptFilter, setDeptFilter] = useState("all");
  const [q, setQ] = useState("");

  const list = useMemo(() => {
    if (!snapshot) return [];
    const needle = q.trim().toLowerCase();
    return snapshot.people
      .filter((p) => (role === "mentor" ? p.isMentor : p.isReviewer))
      .filter((p) => deptFilter === "all" || deptOf(snapshot, p)?.id === deptFilter)
      .filter((p) => {
        if (!needle) return true;
        return [p.name, p.location, tribeOf(snapshot, p)?.name ?? "", ...p.skills].some((s) =>
          s.toLowerCase().includes(needle),
        );
      })
      .sort((a, b) => loadOf(snapshot, b.id, role) - loadOf(snapshot, a.id, role) || b.level - a.level);
  }, [snapshot, role, deptFilter, q]);

  const chartData = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.departments.map((dept) => {
      const holders = peopleInDept(snapshot, dept.id).filter((p) => (role === "mentor" ? p.isMentor : p.isReviewer));
      const used = holders.reduce((acc, h) => acc + loadOf(snapshot, h.id, role), 0);
      const totalCap = holders.reduce((acc, h) => acc + maxAssignsOf(snapshot, h, role), 0);
      return {
        name: dept.name.length > 14 ? dept.name.split(" ")[0] : dept.name,
        used,
        open: Math.max(0, totalCap - used),
      };
    });
  }, [snapshot, role]);

  if (!snapshot) return null;

  const mentorCount = snapshot.people.filter((p) => p.isMentor).length;
  const reviewerCount = snapshot.people.filter((p) => p.isReviewer).length;
  const totalSlots = list.reduce((sum, p) => sum + maxAssignsOf(snapshot, p, role), 0);
  const usedSlots = list.reduce((sum, p) => sum + loadOf(snapshot, p.id, role), 0);
  const fullCount = list.filter((p) => loadOf(snapshot, p.id, role) >= maxAssignsOf(snapshot, p, role)).length;
  const avgLoad = list.length ? (usedSlots / list.length).toFixed(1) : "0.0";
  const suggestions = role === "mentor" ? mentorSuggestions(snapshot) : [];

  return (
    <div className="space-y-5 animate-panel">
      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          value={role}
          onValueChange={(v) => navigate({ to: "/mentors", search: { role: v as Role } })}
        >
          <TabsList>
            <TabsTrigger value="mentor">
              Mentors <Badge variant="neutral" className="ml-1">{mentorCount}</Badge>
            </TabsTrigger>
            <TabsTrigger value="reviewer">
              Reviewers <Badge variant="neutral" className="ml-1">{reviewerCount}</Badge>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="relative min-w-[200px] max-w-xs flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filter ${role}s…`} className="h-9 pl-8" />
        </div>

        <Select value={deptFilter} onValueChange={setDeptFilter}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="All departments" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All departments</SelectItem>
            {snapshot.departments.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label={`Active ${role}s`} value={list.length} sub="Filtered pool size" />
        <StatCard label="Slots Assigned" value={`${usedSlots} / ${totalSlots}`} sub={`${Math.max(0, totalSlots - usedSlots)} slots available`} />
        <StatCard label="Avg Load" value={avgLoad} sub={`Per active ${role}`} />
        <StatCard
          label="At Capacity"
          value={fullCount}
          sub={fullCount > 0 ? "Consider expanding pool" : "All holders have headroom"}
          tone={fullCount > 0 ? "warning" : "primary"}
        />
      </div>

      {/* Utilization chart */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Capacity utilization by department</CardTitle>
          <CardDescription>Assigned slots compared against remaining open capacity across the organization.</CardDescription>
        </CardHeader>
        <CardContent className="h-52 pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
              <RechartsTooltip
                contentStyle={{
                  backgroundColor: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: "8px",
                  color: "var(--popover-foreground)",
                  fontSize: "12px",
                }}
              />
              <Bar dataKey="used" name="Assigned" stackId="cap" fill="var(--primary)" radius={[0, 0, 0, 0]} />
              <Bar dataKey="open" name="Open" stackId="cap" fill="var(--border)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Recommended activations */}
      {suggestions.length > 0 && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold text-foreground">Recommended mentor activations</p>
              <p className="text-[12px] text-muted-foreground">
                Staff & Principal members (L4–L5) with capacity to join the mentor pool.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {suggestions.map((p) => (
                <Tip key={p.id} label={`Activate ${p.name} · L${p.level} · ${p.location}`}>
                  <button
                    type="button"
                    disabled={toggleRole.isPending}
                    onClick={() => toggleRole.mutate({ personId: p.id, role: "mentor" })}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-card py-1 pl-1.5 pr-2.5 text-[12.5px] font-medium transition-colors hover:border-primary hover:bg-primary-soft/50"
                  >
                    <Avatar name={p.name} size="xs" />
                    <span>{firstName(p.name)}</span>
                    <UserPlus className="h-3.5 w-3.5 text-primary" />
                  </button>
                </Tip>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Pool grid */}
      {list.length === 0 ? (
        <Card className="p-10 text-center">
          <Users className="mx-auto h-6 w-6 text-muted-foreground" />
          <p className="mt-2 text-sm font-semibold">No {role}s match your filters</p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => (
            <HolderPoolCard key={`${role}-${p.id}`} snapshot={snapshot} person={p} role={role} />
          ))}
        </div>
      )}
    </div>
  );
}
