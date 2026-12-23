import type { Department, OrgSnapshot, Person, Role, RuleFactor, RuleItem, Tribe } from "./types";

export function personById(snapshot: OrgSnapshot, id: string | null | undefined): Person | undefined {
  if (!id) return undefined;
  return snapshot.people.find((p) => p.id === id);
}

export function tribeOf(snapshot: OrgSnapshot, person: Person): Tribe | undefined {
  return snapshot.tribes.find((t) => t.id === person.tribeId);
}

export function deptOf(snapshot: OrgSnapshot, person: Person): Department | undefined {
  const tribe = tribeOf(snapshot, person);
  if (!tribe) return undefined;
  return snapshot.departments.find((d) => d.id === tribe.departmentId);
}

export function peopleInTribe(snapshot: OrgSnapshot, tribeId: string): Person[] {
  return snapshot.people.filter((p) => p.tribeId === tribeId);
}

export function peopleInDept(snapshot: OrgSnapshot, deptId: string): Person[] {
  const tribeIds = new Set(snapshot.tribes.filter((t) => t.departmentId === deptId).map((t) => t.id));
  return snapshot.people.filter((p) => tribeIds.has(p.tribeId));
}

export function personNeedsMentor(p: Person): boolean {
  return p.level < 5;
}

export function personIssues(p: Person): Role[] {
  const issues: Role[] = [];
  if (personNeedsMentor(p) && !p.mentorId) issues.push("mentor");
  if (!p.reviewerId) issues.push("reviewer");
  return issues;
}

export function deptCoverage(snapshot: OrgSnapshot, role: Role, deptId?: string) {
  const pool = deptId ? peopleInDept(snapshot, deptId) : snapshot.people;
  let eligible = 0;
  let covered = 0;
  for (const p of pool) {
    if (role === "mentor") {
      if (!personNeedsMentor(p)) continue;
      eligible += 1;
      if (p.mentorId) covered += 1;
    } else {
      eligible += 1;
      if (p.reviewerId) covered += 1;
    }
  }
  return {
    pct: eligible === 0 ? 100 : Math.round((covered / eligible) * 100),
    covered,
    eligible,
  };
}

export function loadOf(snapshot: OrgSnapshot, personId: string, role: Role): number {
  return snapshot.people.filter((p) => (role === "mentor" ? p.mentorId === personId : p.reviewerId === personId)).length;
}

export function menteesOf(snapshot: OrgSnapshot, personId: string, role: Role): Person[] {
  return snapshot.people.filter((p) => (role === "mentor" ? p.mentorId === personId : p.reviewerId === personId));
}

export function attentionList(snapshot: OrgSnapshot): { person: Person; needs: Role[] }[] {
  return snapshot.people
    .map((person) => ({ person, needs: personIssues(person) }))
    .filter((entry) => entry.needs.length > 0)
    .sort((a, b) => b.needs.length - a.needs.length || a.person.level - b.person.level || a.person.name.localeCompare(b.person.name));
}

export function mentorSuggestions(snapshot: OrgSnapshot, limit = 5): Person[] {
  return snapshot.people
    .filter((p) => !p.isMentor && p.level >= 4 && loadOf(snapshot, p.id, "mentor") === 0)
    .sort((a, b) => b.level - a.level || b.skills.length - a.skills.length || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export function activeRules(items: RuleItem[]): RuleItem[] {
  return items.filter((i) => i.enabled);
}

export function weightOf(items: RuleItem[], factor: RuleFactor): number {
  return activeRules(items).reduce((sum, item) => {
    if (item.metric.type === "score" && item.metric.factor === factor) {
      return sum + item.metric.weight;
    }
    return sum;
  }, 0);
}

export function maxAssignsOfItems(items: RuleItem[], role: Role): number {
  const caps = activeRules(items)
    .filter((i): i is RuleItem & { metric: { type: "max-assigns"; max: number } } => i.metric.type === "max-assigns")
    .map((i) => i.metric.max);
  return caps.length ? Math.min(...caps) : role === "mentor" ? 4 : 8;
}

export function maxAssignsOf(snapshot: OrgSnapshot, person: Person, role: Role): number {
  const dept = deptOf(snapshot, person);
  if (!dept) return role === "mentor" ? 4 : 8;
  return maxAssignsOfItems(dept.rules[role], role);
}

export function ruleSummary(items: RuleItem[], role: Role): string {
  const on = activeRules(items);
  if (on.length === 0) return "no active rules — equal baseline scoring";

  const wSkill = weightOf(items, "skill");
  const wLoc = weightOf(items, "location");
  const wLvl = weightOf(items, "level");
  const wCap = weightOf(items, "capacity");
  const wSum = wSkill + wLoc + wLvl + wCap;
  const share = (val: number) => (wSum > 0 ? Math.round((val / wSum) * 100) : 0);

  const parts: string[] = [];
  if (wSkill > 0) parts.push(`skills ${share(wSkill)}%`);
  if (wLoc > 0) parts.push(`location ${share(wLoc)}%`);
  if (wLvl > 0) parts.push(`level ${share(wLvl)}%`);
  if (wCap > 0) parts.push(`capacity ${share(wCap)}%`);
  if (on.some((i) => i.metric.type === "same-department")) parts.push("same dept");
  const gaps = on
    .filter((i): i is RuleItem & { metric: { type: "min-level-gap"; gap: number } } => i.metric.type === "min-level-gap")
    .map((i) => i.metric.gap);
  if (gaps.length) parts.push(`gap +${Math.max(...gaps)}`);
  if (on.some((i) => i.metric.type === "max-assigns")) parts.push(`cap ${maxAssignsOfItems(items, role)}`);
  const mins = on
    .filter((i): i is RuleItem & { metric: { type: "min-shared-skills"; min: number } } => i.metric.type === "min-shared-skills")
    .map((i) => i.metric.min);
  if (mins.length) parts.push(`≥${Math.max(...mins)} shared skill`);
  return parts.join(" · ");
}
