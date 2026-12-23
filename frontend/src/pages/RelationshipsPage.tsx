import { useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowRight, Search, UserPlus, Users, X } from "lucide-react";
import type { OrgSnapshot, Person, Role } from "@/lib/types";
import { deptOf, loadOf, maxAssignsOf, menteesOf, personById, tribeOf } from "@/lib/org-helpers";
import { useAssignRole, useOrgSnapshot } from "@/lib/queries";
import { useUIState } from "@/lib/ui-state";
import { cn, firstName } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RelationshipsGraph } from "@/components/shared/RelationshipsGraph";
import { LevelBadge, SegmentedControl } from "@/components/shared/primitives";

function AddLinkDialog({
  snapshot,
  holder,
  role,
  open,
  onClose,
}: {
  snapshot: OrgSnapshot;
  holder: Person;
  role: Role;
  open: boolean;
  onClose: () => void;
}) {
  const assign = useAssignRole();
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();

  const candidates = useMemo(
    () =>
      snapshot.people
        .filter((p) => p.id !== holder.id)
        .filter((p) => (role === "mentor" ? p.mentorId !== holder.id : p.reviewerId !== holder.id))
        .filter((p) => {
          if (!needle) return true;
          const dept = deptOf(snapshot, p);
          const tribe = tribeOf(snapshot, p);
          return [p.name, p.location, dept?.name ?? "", tribe?.name ?? "", ...p.skills].some((s) =>
            s.toLowerCase().includes(needle),
          );
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    [snapshot, holder.id, role, needle],
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add to {firstName(holder.name)}&apos;s {role === "mentor" ? "mentees" : "reviews"}</DialogTitle>
          <DialogDescription>Assign {holder.name} as the selected member&apos;s {role}.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 px-6 pb-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search members…"
              className="pl-9"
            />
          </div>
          <div className="max-h-64 space-y-1 overflow-y-auto pr-0.5">
            {candidates.map((m) => {
              const current = personById(snapshot, role === "mentor" ? m.mentorId : m.reviewerId);
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={assign.isPending}
                  onClick={() => assign.mutate({ personId: m.id, role, targetId: holder.id }, { onSuccess: onClose })}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors hover:border-border hover:bg-secondary/60"
                >
                  <Avatar name={m.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-[13px] font-semibold">
                      <span className="truncate">{m.name}</span>
                      <LevelBadge level={m.level} />
                    </p>
                    <p className="truncate text-[11.5px] text-muted-foreground">
                      {tribeOf(snapshot, m)?.name} · {m.location}
                    </p>
                  </div>
                  {current ? (
                    <Badge variant="warning">has {firstName(current.name)}</Badge>
                  ) : (
                    <Badge variant="neutral">open</Badge>
                  )}
                </button>
              );
            })}
            {candidates.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">No matching members found.</p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function HolderCard({ snapshot, holder, role }: { snapshot: OrgSnapshot; holder: Person; role: Role }) {
  const { openPerson } = useUIState();
  const assign = useAssignRole();
  const [pickerOpen, setPickerOpen] = useState(false);

  const dept = deptOf(snapshot, holder);
  const tribe = tribeOf(snapshot, holder);
  const linked = menteesOf(snapshot, holder.id, role);
  const load = loadOf(snapshot, holder.id, role);
  const cap = maxAssignsOf(snapshot, holder, role);
  const full = load >= cap;

  return (
    <Card className="p-4 transition-colors hover:border-input">
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex shrink-0 items-center gap-3 md:w-[250px]">
          <Avatar name={holder.name} size="lg" />
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => openPerson(holder.id, "profile")}
              className="block max-w-full cursor-pointer truncate text-left text-[13.5px] font-semibold text-foreground hover:text-primary"
            >
              {holder.name}
            </button>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-muted-foreground">
              {dept && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: dept.color }} />}
              {tribe?.name} · L{holder.level}
            </p>
          </div>
          <Badge variant={full ? "destructive" : "neutral"} className="font-mono tabular-nums">
            {load}/{cap}
          </Badge>
        </div>

        <ArrowRight className="hidden h-4 w-4 shrink-0 text-muted-foreground/50 md:block" />

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {linked.length === 0 && (
            <span className="rounded-md border border-dashed border-border px-2.5 py-1 text-[12px] text-muted-foreground">
              No active {role === "mentor" ? "mentees" : "reviews"} — full capacity open
            </span>
          )}
          {linked.map((m) => (
            <span
              key={m.id}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/60 py-1 pl-1.5 pr-1.5 text-[12px]"
            >
              <button
                type="button"
                onClick={() => openPerson(m.id, role)}
                className="flex cursor-pointer items-center gap-1.5 font-medium text-foreground hover:text-primary"
              >
                <Avatar name={m.name} size="xs" className="h-4.5 w-4.5 text-[8px]" />
                <span>{firstName(m.name)}</span>
                <span className="font-mono text-[10px] text-muted-foreground">L{m.level}</span>
              </button>
              <button
                type="button"
                onClick={() => assign.mutate({ personId: m.id, role, targetId: null })}
                aria-label={`Remove ${m.name}`}
                className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <button
            type="button"
            disabled={full}
            onClick={() => setPickerOpen(true)}
            className={cn(
              "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-dashed px-2.5 text-[11.5px] font-medium transition-colors",
              full
                ? "cursor-not-allowed border-border text-muted-foreground/50"
                : "border-primary/40 text-primary hover:border-primary hover:bg-primary-soft",
            )}
          >
            <UserPlus className="h-3 w-3" /> Add
          </button>
        </div>
      </div>
      {pickerOpen && (
        <AddLinkDialog snapshot={snapshot} holder={holder} role={role} open={pickerOpen} onClose={() => setPickerOpen(false)} />
      )}
    </Card>
  );
}

export function RelationshipsPage() {
  const { data: snapshot } = useOrgSnapshot();
  const navigate = useNavigate();
  const search = useSearch({ from: "/relationships" });

  const role: Role = search.role ?? "mentor";
  const view: "list" | "graph" = search.view ?? "list";
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "open">("all");
  const [graphDeptId, setGraphDeptId] = useState<string>(search.dept ?? "");

  const holders = useMemo(() => {
    if (!snapshot) return [];
    const needle = q.trim().toLowerCase();
    return snapshot.people
      .filter((p) => (role === "mentor" ? p.isMentor : p.isReviewer))
      .map((person) => ({ person, linked: menteesOf(snapshot, person.id, role) }))
      .filter(({ person, linked }) => {
        if (filter === "active" && linked.length === 0) return false;
        if (filter === "open" && linked.length > 0) return false;
        if (!needle) return true;
        return (
          person.name.toLowerCase().includes(needle) ||
          linked.some((m) => m.name.toLowerCase().includes(needle)) ||
          (deptOf(snapshot, person)?.name.toLowerCase().includes(needle) ?? false)
        );
      })
      .sort((a, b) => b.linked.length - a.linked.length || a.person.name.localeCompare(b.person.name));
  }, [snapshot, role, q, filter]);

  if (!snapshot) return null;

  const activeGraphDept = snapshot.departments.find((d) => d.id === graphDeptId) ?? snapshot.departments[0];
  const totalLinks = holders.reduce((sum, h) => sum + h.linked.length, 0);

  const updateRoute = (patch: Partial<{ role: Role; view: "list" | "graph"; dept: string }>) => {
    navigate({
      to: "/relationships",
      search: {
        role: patch.role ?? role,
        view: patch.view ?? view,
        dept: patch.dept ?? (graphDeptId || undefined),
      },
    });
  };

  return (
    <div className="space-y-4 animate-panel">
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          value={role}
          onChange={(r) => updateRoute({ role: r })}
          options={[
            { value: "mentor", label: "Mentors" },
            { value: "reviewer", label: "Reviewers" },
          ]}
        />

        {view === "list" ? (
          <>
            <SegmentedControl
              size="sm"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All" },
                { value: "active", label: "Active" },
                { value: "open", label: "Open" },
              ]}
            />
            <div className="relative min-w-[160px] max-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={`Search ${role}s or members…`}
                className="h-9 pl-8"
              />
            </div>
            <Badge variant="neutral" className="hidden font-mono tabular-nums lg:inline-flex">
              {totalLinks} links · {holders.length} {role}s
            </Badge>
          </>
        ) : (
          <Select value={activeGraphDept.id} onValueChange={(v) => { setGraphDeptId(v); updateRoute({ dept: v }); }}>
            <SelectTrigger className="w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {snapshot.departments.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <div className="ml-auto">
          <SegmentedControl
            value={view}
            onChange={(v) => updateRoute({ view: v })}
            options={[
              { value: "list", label: "List" },
              { value: "graph", label: "Graph" },
            ]}
          />
        </div>
      </div>

      {view === "graph" ? (
        <Card className="p-4">
          <RelationshipsGraph snapshot={snapshot} role={role} deptId={activeGraphDept.id} />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {holders.map(({ person }) => (
            <HolderCard key={`${role}-${person.id}`} snapshot={snapshot} holder={person} role={role} />
          ))}
          {holders.length === 0 && (
            <Card className="p-10 text-center">
              <Users className="mx-auto h-6 w-6 text-muted-foreground" />
              <p className="mt-2 text-sm font-semibold">No matching {role}s</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Try another filter or activate {role}s under Mentors & Reviewers.</p>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
