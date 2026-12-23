import { useMemo, useRef, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import type { OrgSnapshot, Person, Role } from "@/lib/types";
import { deptOf, loadOf, maxAssignsOf, personById, personNeedsMentor, tribeOf } from "@/lib/org-helpers";
import { useUIState } from "@/lib/ui-state";
import { useTheme } from "@/components/theme-provider";
import { initials, toneFor } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const ell = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function RelationshipsGraph({
  snapshot,
  role,
  deptId,
}: {
  snapshot: OrgSnapshot;
  role: Role;
  deptId: string;
}) {
  const { openPerson } = useUIState();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const svgRef = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(1);
  const [hover, setHover] = useState<{ id: string; side: "holder" | "member" } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; person: Person; side: "holder" | "member" } | null>(null);

  const dept = snapshot.departments.find((d) => d.id === deptId) ?? snapshot.departments[0];
  const deptTribeIds = useMemo(
    () => new Set(snapshot.tribes.filter((t) => t.departmentId === dept.id).map((t) => t.id)),
    [snapshot.tribes, dept.id],
  );

  const holders = useMemo(
    () =>
      snapshot.people
        .filter((p) => deptTribeIds.has(p.tribeId))
        .filter((p) => (role === "mentor" ? p.isMentor : p.isReviewer))
        .sort((a, b) => loadOf(snapshot, b.id, role) - loadOf(snapshot, a.id, role) || a.name.localeCompare(b.name)),
    [snapshot, deptTribeIds, role],
  );

  const members = useMemo(
    () =>
      snapshot.people
        .filter((p) => deptTribeIds.has(p.tribeId))
        .sort((a, b) => {
          const av = role === "mentor" ? a.mentorId : a.reviewerId;
          const bv = role === "mentor" ? b.mentorId : b.reviewerId;
          return (av ? 1 : 0) - (bv ? 1 : 0) || b.level - a.level || a.name.localeCompare(b.name);
        }),
    [snapshot.people, deptTribeIds, role],
  );

  const ROW = 48;
  const W = 740;
  const H = Math.max(300, Math.max(holders.length, members.length) * ROW + 54);
  const holderX = 12;
  const holderW = 240;
  const memberX = 480;
  const memberW = 248;
  const holderY = (i: number) => 28 + i * ROW;
  const memberY = (i: number) => 28 + i * ROW;

  const holderIndex = useMemo(() => new Map(holders.map((h, i) => [h.id, i])), [holders]);
  const memberIndex = useMemo(() => new Map(members.map((m, i) => [m.id, i])), [members]);

  const links = useMemo(() => {
    const rows: { key: string; d: string; holderId: string; memberId: string; external?: string }[] = [];
    members.forEach((m) => {
      const targetId = role === "mentor" ? m.mentorId : m.reviewerId;
      if (!targetId) return;
      const mi = memberIndex.get(m.id);
      if (mi === undefined) return;
      const my = memberY(mi) + 20;
      const hi = holderIndex.get(targetId);
      if (hi !== undefined) {
        const hy = holderY(hi) + 21;
        rows.push({
          key: `${m.id}-${role}`,
          d: `M ${holderX + holderW} ${hy} C ${holderX + holderW + 96} ${hy}, ${memberX - 96} ${my}, ${memberX} ${my}`,
          holderId: targetId,
          memberId: m.id,
        });
      } else {
        const external = personById(snapshot, targetId);
        rows.push({
          key: `${m.id}-${role}-ext`,
          d: `M ${memberX - 30} ${my} L ${memberX - 4} ${my}`,
          holderId: targetId,
          memberId: m.id,
          external: external ? `${external.name} (${deptOf(snapshot, external)?.name ?? "other"})` : "external",
        });
      }
    });
    return rows;
  }, [members, holderIndex, memberIndex, role, snapshot]);

  const linkOn = (l: (typeof links)[number]) => {
    if (!hover) return true;
    return hover.side === "holder" ? l.holderId === hover.id : l.memberId === hover.id;
  };
  const nodeOn = (id: string, side: "holder" | "member") => {
    if (!hover) return true;
    if (hover.side === side) return hover.id === id;
    if (hover.side === "holder") return links.some((l) => l.holderId === hover.id && l.memberId === id);
    return links.some((l) => l.memberId === hover.id && l.holderId === id);
  };

  const onMove = (e: React.MouseEvent, person: Person, side: "holder" | "member") => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    setHover({ id: person.id, side });
    setTip({
      x: Math.min(Math.max(12, e.clientX - rect.left + 14), Math.max(12, rect.width - 236)),
      y: Math.min(Math.max(12, e.clientY - rect.top + 10), Math.max(12, rect.height - 96)),
      person,
      side,
    });
  };

  const stroke = role === "mentor" ? "var(--primary)" : "var(--warning)";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-4 text-[12px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2" style={{ borderColor: stroke }} />
            {role === "mentor" ? "Mentor → mentee" : "Reviewer → member"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2 border-dotted border-muted-foreground" />
            External holder
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-warning" />
            Needs assignment
          </span>
        </div>
        <div className="inline-flex items-center gap-1 rounded-md border border-border bg-card p-0.5">
          <Button size="icon-xs" variant="ghost" onClick={() => setZoom((z) => Math.max(0.65, +(z - 0.1).toFixed(2)))} aria-label="Zoom out">
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <span className="w-12 text-center font-mono text-[11px] font-medium tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button size="icon-xs" variant="ghost" onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))} aria-label="Zoom in">
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <Button size="icon-xs" variant="ghost" onClick={() => setZoom(1)} aria-label="Reset zoom">
            <RotateCcw className="h-3 w-3" />
          </Button>
        </div>
      </div>

      <div className="relative overflow-x-auto rounded-lg border border-border bg-muted/30 p-3">
        <div style={{ width: `${W * zoom}px`, minWidth: "100%" }}>
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="block w-full" style={{ minHeight: 280 }}>
            <text x={holderX + 4} y={16} fontSize={10} fontWeight={600} fill="var(--muted-foreground)" fontFamily="JetBrains Mono, monospace" letterSpacing={1}>
              {role === "mentor" ? "MENTORS" : "REVIEWERS"} · {holders.length}
            </text>
            <text x={memberX + 4} y={16} fontSize={10} fontWeight={600} fill="var(--muted-foreground)" fontFamily="JetBrains Mono, monospace" letterSpacing={1}>
              MEMBERS · {members.length}
            </text>

            {links.map((l) => {
              const on = linkOn(l);
              return (
                <path
                  key={l.key}
                  d={l.d}
                  fill="none"
                  stroke={l.external ? "var(--muted-foreground)" : stroke}
                  strokeWidth={hover && on ? 2.2 : 1.5}
                  strokeDasharray={l.external ? "2 4" : role === "reviewer" ? "5 4" : undefined}
                  opacity={on ? (l.external ? 0.5 : 0.78) : 0.1}
                  style={{ transition: "opacity 150ms ease" }}
                />
              );
            })}

            {holders.map((h, i) => {
              const y = holderY(i);
              const load = loadOf(snapshot, h.id, role);
              const cap = maxAssignsOf(snapshot, h, role);
              const tone = toneFor(h.name, isDark);
              const on = nodeOn(h.id, "holder");
              return (
                <g
                  key={h.id}
                  style={{ opacity: on ? 1 : 0.25, transition: "opacity 150ms ease" }}
                  onMouseMove={(e) => onMove(e, h, "holder")}
                  onMouseLeave={() => {
                    setHover(null);
                    setTip(null);
                  }}
                >
                  <rect
                    x={holderX}
                    y={y}
                    width={holderW}
                    height={42}
                    rx={8}
                    fill="var(--card)"
                    stroke={hover?.id === h.id ? stroke : "var(--border)"}
                    strokeWidth={hover?.id === h.id ? 1.5 : 1}
                  />
                  <rect
                    x={holderX}
                    y={y + 5}
                    width={3}
                    height={32}
                    rx={1.5}
                    fill={load >= cap ? "var(--destructive)" : load > 0 ? stroke : "var(--border)"}
                  />
                  <circle cx={holderX + 24} cy={y + 21} r={11} fill={tone.bg} />
                  <text x={holderX + 24} y={y + 24.5} fontSize={8.5} fontWeight={700} fill={tone.fg} textAnchor="middle">
                    {initials(h.name)}
                  </text>
                  <text x={holderX + 42} y={y + 18.5} fontSize={11.5} fontWeight={600} fill="var(--foreground)">
                    {ell(h.name, 20)}
                  </text>
                  <text x={holderX + 42} y={y + 32} fontSize={9.2} fill="var(--muted-foreground)" fontFamily="JetBrains Mono, monospace">
                    L{h.level} · {ell(tribeOf(snapshot, h)?.name ?? "", 13)}
                  </text>
                  <text
                    x={holderX + holderW - 10}
                    y={y + 25}
                    fontSize={10.5}
                    fontWeight={600}
                    fill={load >= cap ? "var(--destructive)" : "var(--muted-foreground)"}
                    textAnchor="end"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {load}/{cap}
                  </text>
                </g>
              );
            })}

            {members.map((m, i) => {
              const y = memberY(i);
              const hasLink = Boolean(role === "mentor" ? m.mentorId : m.reviewerId);
              const needsRole = role === "mentor" ? personNeedsMentor(m) && !hasLink : !hasLink;
              const tone = toneFor(m.name, isDark);
              const on = nodeOn(m.id, "member");
              return (
                <g
                  key={m.id}
                  className="cursor-pointer"
                  style={{ opacity: on ? 1 : 0.25, transition: "opacity 150ms ease" }}
                  onMouseMove={(e) => onMove(e, m, "member")}
                  onMouseLeave={() => {
                    setHover(null);
                    setTip(null);
                  }}
                  onClick={() => openPerson(m.id, role)}
                >
                  <rect
                    x={memberX}
                    y={y}
                    width={memberW}
                    height={40}
                    rx={8}
                    fill="var(--card)"
                    stroke={hover?.id === m.id ? stroke : "var(--border)"}
                    strokeWidth={hover?.id === m.id ? 1.5 : 1}
                  />
                  {needsRole && <circle cx={memberX + 10} cy={y + 20} r={3} fill="var(--warning)" />}
                  <circle cx={memberX + 26} cy={y + 20} r={10.5} fill={tone.bg} />
                  <text x={memberX + 26} y={y + 23.5} fontSize={8} fontWeight={700} fill={tone.fg} textAnchor="middle">
                    {initials(m.name)}
                  </text>
                  <text x={memberX + 43} y={y + 17.5} fontSize={11.5} fontWeight={600} fill="var(--foreground)">
                    {ell(m.name, 21)}
                  </text>
                  <text x={memberX + 43} y={y + 31} fontSize={9.2} fill="var(--muted-foreground)" fontFamily="JetBrains Mono, monospace">
                    {hasLink ? (role === "mentor" ? "mentored" : "reviewed") : role === "mentor" ? (personNeedsMentor(m) ? "needs mentor" : "mentor optional") : "needs reviewer"}
                  </text>
                  <rect x={memberX + memberW - 31} y={y + 11} width={22} height={18} rx={4} fill="var(--secondary)" />
                  <text x={memberX + memberW - 20} y={y + 23.5} fontSize={8.5} fontWeight={700} fill="var(--foreground)" textAnchor="middle" fontFamily="JetBrains Mono, monospace">
                    L{m.level}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {tip && (
          <div
            className="surface-popover pointer-events-none absolute z-20 w-56 rounded-lg border border-border bg-popover p-3 text-popover-foreground"
            style={{ left: tip.x, top: tip.y }}
          >
            <p className="truncate text-[13px] font-semibold">{tip.person.name}</p>
            <p className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
              L{tip.person.level} · {tribeOf(snapshot, tip.person)?.name}
            </p>
            <p className="mt-2 text-[11.5px] text-muted-foreground">
              {tip.side === "holder"
                ? `Load: ${loadOf(snapshot, tip.person.id, role)}/${maxAssignsOf(snapshot, tip.person, role)}`
                : `Click to manage ${role}`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
