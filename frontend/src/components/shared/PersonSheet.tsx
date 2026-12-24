import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowRight,
  Mail,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import type { Level, OrgSnapshot, Person, Role, ScoredCandidate } from "@/lib/types";
import { deptOf, personById, tribeOf } from "@/lib/org-helpers";
import { useAIStatus, useAssignRole, useDeletePerson, usePersonAIAdvice, usePersonProposals, useUpdatePerson } from "@/lib/queries";
import { useUIState } from "@/lib/ui-state";
import { cn, LEVEL_LABELS } from "@/lib/utils";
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
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LevelBadge, ScoreBars, SkillRow } from "./primitives";

function scoreTone(score: number) {
  if (score >= 75) return "text-primary";
  if (score >= 55) return "text-warning";
  return "text-muted-foreground";
}

function CandidateCard({
  snapshot,
  candidate,
  rank,
  isCurrent,
  pending,
  onAssign,
}: {
  snapshot: OrgSnapshot;
  candidate: ScoredCandidate;
  rank: number;
  isCurrent: boolean;
  pending: boolean;
  onAssign: (targetId: string) => void;
}) {
  const tribe = tribeOf(snapshot, candidate.person);
  const dept = deptOf(snapshot, candidate.person);
  return (
    <div
      className={cn(
        "rounded-lg border p-3 transition-colors",
        isCurrent ? "border-primary/40 bg-primary-soft/50" : "border-border bg-card hover:border-input",
      )}
    >
      <div className="flex items-center gap-3">
        <span className="w-4 shrink-0 text-center font-mono text-[11px] font-medium text-muted-foreground">{rank}</span>
        <Avatar name={candidate.person.name} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[13.5px] font-semibold text-foreground">{candidate.person.name}</span>
            <LevelBadge level={candidate.person.level} />
            {candidate.relaxed.length > 0 && (
              <Badge variant="warning">
                <AlertTriangle className="h-3 w-3" /> relaxed
              </Badge>
            )}
          </div>
          <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
            {tribe?.name} · {dept?.name} · {candidate.person.location}
          </p>
        </div>
        <ScoreBars parts={candidate.parts} />
        <div className="w-11 shrink-0 text-center">
          <p className={cn("font-mono text-base font-semibold leading-none tabular-nums", scoreTone(candidate.score))}>
            {candidate.score}
          </p>
          <p className="mt-0.5 text-[9.5px] uppercase tracking-wider text-muted-foreground">match</p>
        </div>
        <div className="w-[74px] shrink-0 text-right">
          {isCurrent ? (
            <Badge variant="solid">Current</Badge>
          ) : (
            <Button size="xs" variant="soft" disabled={pending} onClick={() => onAssign(candidate.person.id)}>
              <UserPlus className="h-3 w-3" /> Assign
            </Button>
          )}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1 pl-7">
        {candidate.reasons.map((r) => (
          <span key={r} className="rounded bg-secondary px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
            {r}
          </span>
        ))}
        {candidate.relaxed.map((r) => (
          <span key={r} className="rounded bg-warning-soft px-1.5 py-0.5 text-[10.5px] font-medium text-warning">
            {r}
          </span>
        ))}
      </div>
    </div>
  );
}

function RoleAssignmentTab({
  snapshot,
  person,
  role,
  onNavigateRules,
}: {
  snapshot: OrgSnapshot;
  person: Person;
  role: Role;
  onNavigateRules: (deptId: string, role: Role) => void;
}) {
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [contextNote, setContextNote] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 150);
    return () => clearTimeout(t);
  }, [q]);

  const proposalsQuery = usePersonProposals(person.id, role, debouncedQ);
  const assignMutation = useAssignRole();
  const aiStatusQuery = useAIStatus(true);
  const adviceMutation = usePersonAIAdvice();

  useEffect(() => {
    adviceMutation.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person.id, role]);

  const currentId = role === "mentor" ? person.mentorId : person.reviewerId;
  const current = personById(snapshot, currentId);
  const dept = deptOf(snapshot, person);
  const data = proposalsQuery.data;
  const advice = adviceMutation.data;
  const aiStatus = aiStatusQuery.data;

  const handleAssign = (targetId: string | null) => {
    assignMutation.mutate(
      { personId: person.id, role, targetId },
      {
        onSuccess: () => {
          setQ("");
          setDebouncedQ("");
        },
      },
    );
  };

  const searching = debouncedQ.trim().length > 0;
  const displayList = searching ? (data?.searchResults ?? []) : (data?.top ?? []);

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Current assignment strip */}
      <div className="flex items-center gap-2.5 rounded-lg border border-border bg-secondary/40 px-3.5 py-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Current {role}
        </span>
        {current ? (
          <>
            <span className="h-3.5 w-px bg-border" />
            <Avatar name={current.name} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-foreground">{current.name}</p>
            </div>
            <LevelBadge level={current.level} />
            <Button
              size="xs"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
              disabled={assignMutation.isPending}
              onClick={() => handleAssign(null)}
            >
              <UserMinus className="h-3.5 w-3.5" /> Remove
            </Button>
          </>
        ) : (
          <span className="text-[13px] text-muted-foreground">Unassigned — pick a recommendation or search below</span>
        )}
      </div>

      {/* Hybrid AI Advisor (Opt-in Google ADK) */}
      <div className="rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            <span className="text-[12.5px] font-semibold text-foreground">Hybrid AI Advisor</span>
            <Badge variant="neutral" className="font-mono text-[10px]">
              {aiStatus ? `${aiStatus.provider} · ${aiStatus.model}` : "ADK"}
            </Badge>
          </div>
          <Button
            size="xs"
            variant="soft"
            disabled={adviceMutation.isPending || proposalsQuery.isLoading}
            onClick={() => adviceMutation.mutate({ personId: person.id, role, contextNote })}
          >
            <Sparkles className="h-3 w-3" />
            {adviceMutation.isPending ? "Analyzing…" : advice ? "Re-analyze" : "Analyze matches"}
          </Button>
        </div>

        <Input
          value={contextNote}
          onChange={(e) => setContextNote(e.target.value)}
          placeholder="Optional context (e.g. timezone overlap, Staff growth, domain focus)…"
          className="mt-2 h-8 text-[12px]"
        />

        {adviceMutation.isPending && (
          <div className="mt-2.5 space-y-1.5">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3.5 w-full" />
          </div>
        )}

        {advice && !adviceMutation.isPending && (
          <div className="mt-2.5 space-y-2 rounded-md border border-border bg-secondary/40 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant={advice.mode === "hybrid_adk" ? "default" : "warning"}>
                  {advice.mode === "hybrid_adk" ? "ADK Hybrid" : "Deterministic Fallback"}
                </Badge>
                <span className="text-[12.5px] font-semibold text-foreground">{advice.headline}</span>
              </div>
              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">{advice.latencyMs}ms</span>
            </div>

            <p className="text-[12px] leading-relaxed text-muted-foreground">{advice.rationale}</p>

            {advice.semanticInsights.length > 0 && (
              <div className="space-y-1 pt-0.5">
                {advice.semanticInsights.slice(0, 2).map((ins) => (
                  <div key={ins.candidateId} className="text-[11.5px] text-foreground/90">
                    <span className="font-semibold">{ins.candidateName}:</span>{" "}
                    <span className="text-muted-foreground">{ins.note}</span>
                    {ins.adjacentSkills.length > 0 && (
                      <span className="ml-1.5 inline-flex flex-wrap gap-1 align-middle">
                        {ins.adjacentSkills.map((sk) => (
                          <span key={sk} className="rounded bg-card px-1.5 py-0.5 text-[10px] font-medium text-primary border border-border">
                            +{sk}
                          </span>
                        ))}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {advice.tradeoffs.length > 0 && (
              <p className="text-[11px] text-warning">{advice.tradeoffs.join(" · ")}</p>
            )}

            {advice.recommendedCandidateId && advice.recommendedCandidateId !== currentId && (
              <div className="flex justify-end pt-0.5">
                <Button
                  size="xs"
                  disabled={assignMutation.isPending}
                  onClick={() => handleAssign(advice.recommendedCandidateId)}
                >
                  <UserPlus className="h-3 w-3" /> Assign {advice.recommendedCandidateName}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Search active ${role}s by name, skill, tribe, or city…`}
          className="pl-9 pr-14"
        />
        {q && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              setDebouncedQ("");
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded px-1.5 py-0.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>

      {data?.relaxedAll && !searching && displayList.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning-soft/70 px-3 py-2 text-[12px] font-medium text-warning">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          No active {role} meets every {dept?.name} constraint right now. Showing closest matches with rules relaxed.
        </div>
      )}

      {/* Results list */}
      <div className="flex-1 space-y-2 overflow-y-auto pr-0.5">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {searching ? (
            <>Search results ({displayList.length})</>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Recommended by {dept?.name} policy
            </>
          )}
        </p>

        {proposalsQuery.isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-20 w-full rounded-lg" />
            ))}
          </div>
        ) : proposalsQuery.isError ? (
          <div className="rounded-lg border border-dashed border-destructive/40 bg-destructive/5 px-4 py-8 text-center">
            <p className="text-sm font-medium text-foreground">Could not load policy recommendations</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {proposalsQuery.error instanceof Error
                ? proposalsQuery.error.message
                : "Failed to fetch ranked candidates."}
            </p>
            <Button
              size="xs"
              variant="outline"
              className="mt-3"
              onClick={() => proposalsQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : displayList.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-10 text-center">
            <p className="text-sm font-medium text-foreground">
              {searching ? `No ${role} matches “${debouncedQ.trim()}”` : `No active ${role}s available`}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {searching
                ? `Try another query or clear search to view policy picks.`
                : `Activate ${role}s in the Mentors & Reviewers directory.`}
            </p>
          </div>
        ) : (
          displayList.map((cand, idx) => (
            <CandidateCard
              key={cand.person.id}
              snapshot={snapshot}
              candidate={cand}
              rank={idx + 1}
              isCurrent={cand.person.id === currentId}
              pending={assignMutation.isPending}
              onAssign={(targetId) => handleAssign(targetId)}
            />
          ))
        )}
      </div>

      {/* Policy footer */}
      {dept && (
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-[12px] text-muted-foreground">
          <span className="truncate">
            {data?.ruleSummary ??
              (proposalsQuery.isError ? "Policy summary unavailable" : "Loading policy summary…")}
          </span>
          <button
            type="button"
            onClick={() => onNavigateRules(dept.id, role)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-medium text-primary hover:underline"
          >
            Configure {dept.name} rules <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}

function ProfileTab({
  snapshot,
  person,
  onDeleted,
}: {
  snapshot: OrgSnapshot;
  person: Person;
  onDeleted: () => void;
}) {
  const updatePerson = useUpdatePerson();
  const deletePerson = useDeletePerson();

  const [name, setName] = useState(person.name);
  const [email, setEmail] = useState(person.email ?? "");
  const [title, setTitle] = useState(person.title ?? "");
  const [tribeId, setTribeId] = useState(person.tribeId);
  const [level, setLevel] = useState<string>(String(person.level));
  const [location, setLocation] = useState(person.location);
  const [skills, setSkills] = useState<string[]>(person.skills);
  const [skillInput, setSkillInput] = useState("");
  const [isMentor, setIsMentor] = useState(person.isMentor);
  const [isReviewer, setIsReviewer] = useState(person.isReviewer);

  useEffect(() => {
    setName(person.name);
    setEmail(person.email ?? "");
    setTitle(person.title ?? "");
    setTribeId(person.tribeId);
    setLevel(String(person.level));
    setLocation(person.location);
    setSkills(person.skills);
    setIsMentor(person.isMentor);
    setIsReviewer(person.isReviewer);
  }, [person]);

  const addSkill = () => {
    const cleaned = skillInput.trim();
    if (!cleaned) return;
    if (!skills.some((s) => s.toLowerCase() === cleaned.toLowerCase())) {
      setSkills((prev) => [...prev, cleaned]);
    }
    setSkillInput("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !location.trim()) return;
    updatePerson.mutate({
      personId: person.id,
      patch: {
        name: name.trim(),
        email: email.trim() || null,
        title: title.trim() || null,
        tribeId,
        level: Number(level) as Level,
        location: location.trim(),
        skills,
        isMentor,
        isReviewer,
      },
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto pr-1">
      <div className="grid gap-3.5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="prof-name">Full name</Label>
          <Input id="prof-name" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="prof-email">Work email</Label>
          <Input id="prof-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@canopy.io" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="prof-title">Job title</Label>
          <Input id="prof-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Senior Engineer" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="prof-loc">Location</Label>
          <Input id="prof-loc" value={location} onChange={(e) => setLocation(e.target.value)} required />
        </div>
        <div className="space-y-1.5">
          <Label>Tribe</Label>
          <Select value={tribeId} onValueChange={setTribeId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {snapshot.tribes.map((t) => {
                const d = snapshot.departments.find((x) => x.id === t.departmentId);
                return (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name} ({d?.name})
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Level</Label>
          <Select value={level} onValueChange={setLevel}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[1, 2, 3, 4, 5].map((lv) => (
                <SelectItem key={lv} value={String(lv)}>
                  L{lv} · {LEVEL_LABELS[lv]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Skills</Label>
        <div className="flex gap-2">
          <Input
            value={skillInput}
            onChange={(e) => setSkillInput(e.target.value)}
            placeholder="Add skill and press Enter"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addSkill();
              }
            }}
          />
          <Button type="button" variant="outline" onClick={addSkill}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {skills.map((skill) => (
            <span
              key={skill}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-0.5 text-xs font-medium"
            >
              {skill}
              <button
                type="button"
                onClick={() => setSkills((prev) => prev.filter((s) => s !== skill))}
                className="cursor-pointer text-muted-foreground hover:text-destructive"
                aria-label={`Remove ${skill}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      </div>

      <div className="grid gap-3 rounded-lg border border-border bg-secondary/40 p-3.5 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[13px] font-medium text-foreground">Active Mentor</p>
            <p className="text-[11.5px] text-muted-foreground">Eligible in mentor proposals</p>
          </div>
          <Switch checked={isMentor} onCheckedChange={setIsMentor} />
        </div>
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[13px] font-medium text-foreground">Active Reviewer</p>
            <p className="text-[11.5px] text-muted-foreground">Eligible in reviewer proposals</p>
          </div>
          <Switch checked={isReviewer} onCheckedChange={setIsReviewer} />
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-border pt-4">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="text-destructive hover:bg-destructive-soft hover:text-destructive">
              <Trash2 className="h-3.5 w-3.5" /> Remove member
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove {person.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently deletes {person.name} from PostgreSQL. Anyone mentored or reviewed by them will have that slot cleared.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                destructive
                onClick={() => deletePerson.mutate(person.id, { onSuccess: onDeleted })}
              >
                Remove
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Button type="submit" disabled={updatePerson.isPending}>
          {updatePerson.isPending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

export function PersonSheet({ snapshot }: { snapshot: OrgSnapshot }) {
  const { personSheet, closePerson, openPerson } = useUIState();
  const navigate = useNavigate();

  const person = personSheet ? personById(snapshot, personSheet.id) : undefined;
  const open = Boolean(personSheet && person);

  const tribe = person ? tribeOf(snapshot, person) : undefined;
  const dept = person ? deptOf(snapshot, person) : undefined;

  return (
    <Sheet open={open} onOpenChange={(o) => !o && closePerson()}>
      <SheetContent className="flex h-full flex-col gap-0 p-0">
        {person && (
          <>
            <SheetHeader className="shrink-0">
              <div className="flex items-start gap-3.5">
                <Avatar name={person.name} size="xl" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <SheetTitle className="truncate">{person.name}</SheetTitle>
                    <LevelBadge level={person.level} />
                    {person.level === 5 && <Badge variant="neutral">Mentor optional</Badge>}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
                    {dept && (
                      <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: dept.color }} />
                        {dept.name} · {tribe?.name}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> {person.location}
                    </span>
                    {person.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3 w-3" /> {person.email}
                      </span>
                    )}
                  </div>
                  {person.skills.length > 0 && (
                    <div className="mt-2.5">
                      <SkillRow skills={person.skills} max={6} />
                    </div>
                  )}
                </div>
              </div>
            </SheetHeader>

            <Tabs
              value={personSheet?.tab ?? "mentor"}
              onValueChange={(val) => openPerson(person.id, val as Role | "profile")}
              className="flex min-h-0 flex-1 flex-col px-6 pb-5 pt-4"
            >
              <TabsList className="w-fit">
                <TabsTrigger value="mentor">Mentor</TabsTrigger>
                <TabsTrigger value="reviewer">Reviewer</TabsTrigger>
                <TabsTrigger value="profile">Profile</TabsTrigger>
              </TabsList>

              <TabsContent value="mentor" className="min-h-0 flex-1 overflow-hidden">
                <RoleAssignmentTab
                  snapshot={snapshot}
                  person={person}
                  role="mentor"
                  onNavigateRules={(deptId, role) => {
                    closePerson();
                    navigate({ to: "/rules", search: { dept: deptId, role } });
                  }}
                />
              </TabsContent>
              <TabsContent value="reviewer" className="min-h-0 flex-1 overflow-hidden">
                <RoleAssignmentTab
                  snapshot={snapshot}
                  person={person}
                  role="reviewer"
                  onNavigateRules={(deptId, role) => {
                    closePerson();
                    navigate({ to: "/rules", search: { dept: deptId, role } });
                  }}
                />
              </TabsContent>
              <TabsContent value="profile" className="min-h-0 flex-1 overflow-y-auto">
                <ProfileTab snapshot={snapshot} person={person} onDeleted={closePerson} />
              </TabsContent>
            </Tabs>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
