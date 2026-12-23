import { useMemo, useRef, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import type { Department, OrgSnapshot, Person } from "@/lib/types";
import { peopleInTribe, personById, personIssues } from "@/lib/org-helpers";
import { useUIState } from "@/lib/ui-state";
import { Button } from "@/components/ui/button";

const PAD = 20;
const DEPT_W = 210;
const DEPT_H = 58;
const TRIBE_Y = 122;
const TRIBE_H = 44;
const MEMBER_Y0 = 202;
const ROW_H = 48;
const NODE_H = 40;
const NODE_W = 248;
const COL_GAP = 46;
const INDENT = 16;
const MAX_DEPTH = 3;

type MemberNode = { id: string; x: number; y: number; w: number; depth: number };
type TribeCol = { tribeId: string; name: string; colX: number; memberNodes: MemberNode[] };

function trunc(s: string, max: number) {
  return s.length > max ? `${s.slice(0, Math.max(1, max - 1)).trimEnd()}…` : s;
}

export function DeptGraph({ snapshot, dept }: { snapshot: OrgSnapshot; dept: Department }) {
  const { openPerson } = useUIState();
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const svgRef = useRef<SVGSVGElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; person: Person } | null>(null);

  const layout = useMemo(() => {
    const tribes = snapshot.tribes.filter((t) => t.departmentId === dept.id);
    const cols: TribeCol[] = tribes.map((t, ti) => {
      const ppl = peopleInTribe(snapshot, t.id);
      const ids = new Set(ppl.map((p) => p.id));
      const children = new Map<string, Person[]>();
      ppl.forEach((p) => {
        if (p.mentorId && ids.has(p.mentorId)) {
          const list = children.get(p.mentorId) ?? [];
          list.push(p);
          children.set(p.mentorId, list);
        }
      });
      const sortFn = (a: Person, b: Person) => b.level - a.level || a.name.localeCompare(b.name);
      const roots = ppl.filter((p) => !p.mentorId || !ids.has(p.mentorId)).sort(sortFn);
      const order: { id: string; depth: number }[] = [];
      const seen = new Set<string>();
      const visit = (p: Person, depth: number) => {
        if (seen.has(p.id)) return;
        seen.add(p.id);
        order.push({ id: p.id, depth: Math.min(depth, MAX_DEPTH) });
        (children.get(p.id) ?? []).sort(sortFn).forEach((c) => visit(c, depth + 1));
      };
      roots.forEach((r) => visit(r, 0));
      ppl.forEach((p) => {
        if (!seen.has(p.id)) order.push({ id: p.id, depth: 0 });
      });

      const colX = PAD + ti * (NODE_W + COL_GAP);
      const memberNodes = order.map((o, i) => ({
        id: o.id,
        x: colX + o.depth * INDENT,
        y: MEMBER_Y0 + i * ROW_H,
        w: NODE_W - o.depth * INDENT,
        depth: o.depth,
      }));
      return { tribeId: t.id, name: t.name, colX, memberNodes };
    });

    const maxRows = Math.max(1, ...cols.map((c) => c.memberNodes.length));
    const H = MEMBER_Y0 + maxRows * ROW_H + 32;
    const W = Math.max(PAD * 2 + DEPT_W + 40, PAD * 2 + cols.length * (NODE_W + COL_GAP) - COL_GAP);
    const memberNodes = cols.flatMap((c) => c.memberNodes);
    const nodeById = new Map(memberNodes.map((n) => [n.id, n]));
    const tribeNodes = cols.map((c) => ({
      id: c.tribeId,
      name: c.name,
      x: c.colX + 8,
      w: NODE_W - 16,
      y: TRIBE_Y,
      count: c.memberNodes.length,
    }));
    const deptX = (W - DEPT_W) / 2;
    return { cols, tribeNodes, memberNodes, nodeById, deptX, deptY: 22, W, H };
  }, [snapshot, dept.id]);

  const { W, H, nodeById } = layout;

  const hoverUp = useMemo(() => {
    const s = new Set<string>();
    if (!hoverId) return s;
    let cur = personById(snapshot, hoverId);
    while (cur?.mentorId) {
      s.add(cur.mentorId);
      cur = personById(snapshot, cur.mentorId);
    }
    return s;
  }, [hoverId, snapshot]);

  const related = useMemo(() => {
    if (!hoverId) return null;
    const s = new Set<string>([hoverId, ...hoverUp]);
    snapshot.people.forEach((p) => {
      if (p.mentorId === hoverId || p.reviewerId === hoverId) s.add(p.id);
    });
    const cur = personById(snapshot, hoverId);
    if (cur?.mentorId) s.add(cur.mentorId);
    if (cur?.reviewerId) s.add(cur.reviewerId);
    return s;
  }, [hoverId, hoverUp, snapshot]);

  const chainEdges = useMemo(() => {
    const edges: { key: string; d: string; parentId: string; childId: string }[] = [];
    layout.cols.forEach((c) => {
      c.memberNodes.forEach((n) => {
        if (n.depth === 0) return;
        const p = personById(snapshot, n.id);
        const parent = p ? nodeById.get(p.mentorId ?? "") : undefined;
        if (!p || !parent) return;
        const x1 = parent.x + parent.w / 2;
        const y1 = parent.y + NODE_H;
        const x2 = n.x + 20;
        const y2 = n.y - 1;
        edges.push({
          key: `${n.id}-chain`,
          d: `M ${x1} ${y1} C ${x1} ${y1 + 12}, ${x2} ${y2 - 12}, ${x2} ${y2}`,
          parentId: p.mentorId ?? "",
          childId: n.id,
        });
      });
    });
    return edges;
  }, [layout, snapshot, nodeById]);

  const memberLinks = useMemo(() => {
    const rows: { key: string; d: string; kind: "mentor" | "reviewer"; from: string; to: string }[] = [];
    const curve = (n: MemberNode, t: MemberNode, kind: "mentor" | "reviewer") => {
      const x1 = n.x;
      const y1 = n.y + (kind === "mentor" ? 14 : 26);
      const x2 = t.x;
      const y2 = t.y + (kind === "mentor" ? 14 : 26);
      const cx = Math.max(8, Math.min(x1, x2) - (kind === "mentor" ? 24 : 12));
      return `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`;
    };
    layout.memberNodes.forEach((n) => {
      const p = personById(snapshot, n.id);
      if (!p) return;
      const m = personById(snapshot, p.mentorId);
      const r = personById(snapshot, p.reviewerId);
      const mNode = m ? nodeById.get(m.id) : undefined;
      const rNode = r ? nodeById.get(r.id) : undefined;
      if (m && mNode && m.tribeId !== p.tribeId) {
        rows.push({ key: `${p.id}-m`, d: curve(n, mNode, "mentor"), kind: "mentor", from: p.id, to: m.id });
      }
      if (r && rNode) {
        rows.push({ key: `${p.id}-r`, d: curve(n, rNode, "reviewer"), kind: "reviewer", from: p.id, to: r.id });
      }
    });
    return rows;
  }, [layout, snapshot, nodeById]);

  const onMove = (e: React.MouseEvent, person: Person) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    setHoverId(person.id);
    setTip({
      x: Math.min(Math.max(12, e.clientX - box.left + 16), Math.max(12, box.width - 248)),
      y: Math.min(Math.max(12, e.clientY - box.top + 12), Math.max(12, box.height - 130)),
      person,
    });
  };

  const deptLead = personById(snapshot, dept.leadId);
  const tipMentor = tip ? personById(snapshot, tip.person.mentorId) : undefined;
  const tipReviewer = tip ? personById(snapshot, tip.person.reviewerId) : undefined;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-4 text-[12px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2" style={{ borderColor: "var(--primary)" }} />
            Mentor chain
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: "var(--warning)" }} />
            Reviewer link
          </span>
          <span className="hidden sm:inline">Hover to trace ancestry · Click node to manage</span>
        </div>
        <div className="inline-flex items-center gap-1 rounded-md border border-border bg-card p-0.5">
          <Button size="icon-xs" variant="ghost" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(2)))} aria-label="Zoom out">
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <span className="w-12 text-center font-mono text-[11px] font-medium tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button size="icon-xs" variant="ghost" onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))} aria-label="Zoom in">
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <Button size="icon-xs" variant="ghost" onClick={() => setZoom(1)} aria-label="Reset zoom">
            <RotateCcw className="h-3 w-3" />
          </Button>
        </div>
      </div>

      <div className="relative overflow-x-auto rounded-lg border border-border bg-muted/30 p-4">
        <div className="mx-auto" style={{ width: `${W * zoom}px` }}>
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="block w-full" style={{ minHeight: 280 }}>
            {/* dept -> tribe edges */}
            {layout.tribeNodes.map((t) => (
              <path
                key={`dt-${t.id}`}
                d={`M ${layout.deptX + DEPT_W / 2} ${layout.deptY + DEPT_H} C ${layout.deptX + DEPT_W / 2} ${TRIBE_Y - 20}, ${t.x + t.w / 2} ${TRIBE_Y - 20}, ${t.x + t.w / 2} ${TRIBE_Y}`}
                fill="none"
                stroke="var(--border)"
                strokeWidth={1.5}
              />
            ))}

            {/* tribe bands + roots */}
            {layout.cols.map((c) => {
              const bandH = Math.max(ROW_H, c.memberNodes.length * ROW_H + 8);
              const tNode = layout.tribeNodes.find((t) => t.id === c.tribeId)!;
              return (
                <g key={`band-${c.tribeId}`}>
                  <rect
                    x={c.colX - 8}
                    y={MEMBER_Y0 - 12}
                    width={NODE_W + 16}
                    height={bandH}
                    rx={12}
                    fill="var(--secondary)"
                    opacity={0.55}
                  />
                  {c.memberNodes
                    .filter((n) => n.depth === 0)
                    .map((r) => (
                      <path
                        key={`tm-${c.tribeId}-${r.id}`}
                        d={`M ${tNode.x + tNode.w / 2} ${TRIBE_Y + TRIBE_H} C ${tNode.x + tNode.w / 2} ${MEMBER_Y0 - 20}, ${r.x + r.w / 2} ${r.y - 18}, ${r.x + r.w / 2} ${r.y}`}
                        fill="none"
                        stroke="var(--border)"
                        strokeWidth={1.5}
                      />
                    ))}
                </g>
              );
            })}

            {/* chain edges */}
            {chainEdges.map((e) => {
              const active = related !== null && (hoverUp.has(e.childId) || e.parentId === hoverId);
              const dim = related !== null && !active;
              return (
                <path
                  key={e.key}
                  d={e.d}
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth={active ? 2.2 : 1.5}
                  opacity={dim ? 0.14 : active ? 1 : 0.65}
                  style={{ transition: "opacity 150ms ease" }}
                />
              );
            })}

            {/* reviewer & cross-tribe mentor links */}
            {memberLinks.map((l) => {
              const active = related !== null && (l.from === hoverId || l.to === hoverId);
              const dim = related !== null && !active;
              return (
                <path
                  key={l.key}
                  d={l.d}
                  fill="none"
                  stroke={l.kind === "mentor" ? "var(--primary)" : "var(--warning)"}
                  strokeWidth={active ? 2.2 : 1.5}
                  strokeDasharray={l.kind === "reviewer" ? "5 4" : undefined}
                  opacity={dim ? 0.12 : active ? 1 : 0.65}
                  style={{ transition: "opacity 150ms ease" }}
                />
              );
            })}

            {/* department node */}
            <g>
              <rect x={layout.deptX} y={layout.deptY} width={DEPT_W} height={DEPT_H} rx={10} fill="var(--card)" stroke={dept.color} strokeWidth={1.8} />
              <circle cx={layout.deptX + 18} cy={layout.deptY + 23} r={5} fill={dept.color} />
              <text x={layout.deptX + 30} y={layout.deptY + 27} fontSize={13.5} fontWeight={700} fill="var(--foreground)" fontFamily="Plus Jakarta Sans, sans-serif">
                {trunc(dept.name, 20)}
              </text>
              <text x={layout.deptX + 14} y={layout.deptY + 45} fontSize={10} fill="var(--muted-foreground)" fontFamily="JetBrains Mono, monospace">
                {layout.cols.length} {layout.cols.length === 1 ? "tribe" : "tribes"} · lead {deptLead ? trunc(deptLead.name.split(" ")[0], 11) : "—"}
              </text>
            </g>

            {/* tribe nodes */}
            {layout.tribeNodes.map((t) => (
              <g key={t.id}>
                <rect x={t.x} y={t.y} width={t.w} height={TRIBE_H} rx={8} fill="var(--card)" stroke="var(--border)" />
                <text x={t.x + 12} y={t.y + 19} fontSize={12} fontWeight={600} fill="var(--foreground)">
                  {trunc(t.name, 20)}
                </text>
                <text x={t.x + 12} y={t.y + 34} fontSize={9.5} fill="var(--muted-foreground)" fontFamily="JetBrains Mono, monospace">
                  {t.count} member{t.count === 1 ? "" : "s"}
                </text>
              </g>
            ))}

            {/* member nodes */}
            {layout.memberNodes.map((n) => {
              const p = personById(snapshot, n.id);
              if (!p) return null;
              const issues = personIssues(p);
              const m = personById(snapshot, p.mentorId);
              const r = personById(snapshot, p.reviewerId);
              const dim = related !== null && !related.has(n.id);
              const isHover = hoverId === n.id;
              return (
                <g
                  key={n.id}
                  className="cursor-pointer"
                  style={{ opacity: dim ? 0.25 : 1, transition: "opacity 150ms ease" }}
                  onMouseMove={(e) => onMove(e, p)}
                  onMouseLeave={() => {
                    setHoverId(null);
                    setTip(null);
                  }}
                  onClick={() => openPerson(n.id)}
                >
                  <rect
                    x={n.x}
                    y={n.y}
                    width={n.w}
                    height={NODE_H}
                    rx={8}
                    fill="var(--card)"
                    stroke={isHover ? "var(--primary)" : "var(--border)"}
                    strokeWidth={isHover ? 1.6 : 1}
                  />
                  <rect
                    x={n.x}
                    y={n.y + 4}
                    width={3}
                    height={NODE_H - 8}
                    rx={1.5}
                    fill={issues.length ? "var(--warning)" : "var(--primary)"}
                  />
                  <rect
                    x={n.x + 11}
                    y={n.y + 11}
                    width={22}
                    height={18}
                    rx={4}
                    fill={issues.length ? "var(--warning-soft)" : "var(--primary-soft)"}
                  />
                  <text
                    x={n.x + 22}
                    y={n.y + 23.5}
                    fontSize={8.5}
                    fontWeight={700}
                    textAnchor="middle"
                    fill={issues.length ? "var(--warning)" : "var(--primary)"}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    L{p.level}
                  </text>
                  <text x={n.x + 40} y={n.y + 17.5} fontSize={11.5} fontWeight={600} fill="var(--foreground)">
                    {trunc(p.name, Math.max(10, Math.floor((n.w - 86) / 6.2)))}
                  </text>
                  <text x={n.x + 40} y={n.y + 31} fontSize={9.2} fill="var(--muted-foreground)" fontFamily="JetBrains Mono, monospace">
                    {n.depth > 0 && m ? trunc(`↳ via ${m.name.split(" ")[0]}`, 20) : trunc(p.location, 18)}
                  </text>
                  <g transform={`translate(${n.x + n.w - 40}, 0)`}>
                    {m && (
                      <>
                        <rect x={0} y={n.y + 12} width={15} height={15} rx={4} fill="var(--primary-soft)" />
                        <text x={7.5} y={n.y + 22.5} fontSize={8} fontWeight={700} fill="var(--primary)" textAnchor="middle">
                          M
                        </text>
                      </>
                    )}
                    {r && (
                      <>
                        <rect x={18} y={n.y + 12} width={15} height={15} rx={4} fill="var(--warning-soft)" />
                        <text x={25.5} y={n.y + 22.5} fontSize={8} fontWeight={700} fill="var(--warning)" textAnchor="middle">
                          R
                        </text>
                      </>
                    )}
                  </g>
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
              L{tip.person.level} · {tip.person.location}
            </p>
            <div className="mt-2 space-y-1 border-t border-border pt-2 text-[11.5px]">
              <p className="truncate">
                <span className="text-muted-foreground">Mentor:</span>{" "}
                {tipMentor ? <b className="text-foreground">{tipMentor.name}</b> : <span className="text-warning font-medium">Unassigned</span>}
              </p>
              <p className="truncate">
                <span className="text-muted-foreground">Reviewer:</span>{" "}
                {tipReviewer ? <b className="text-foreground">{tipReviewer.name}</b> : <span className="text-warning font-medium">Unassigned</span>}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
