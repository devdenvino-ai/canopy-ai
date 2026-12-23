import React from "react";
import { Check, Pencil } from "lucide-react";
import type { Level, Person, Role, ScoreParts } from "@/lib/types";
import { cn, firstName, LEVEL_LABELS } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Tip } from "@/components/ui/tooltip";

const LEVEL_STYLES: Record<Level, string> = {
  1: "bg-secondary text-muted-foreground border-border",
  2: "bg-secondary text-secondary-foreground border-border",
  3: "bg-sky-500/10 text-sky-700 border-sky-500/20 dark:text-sky-300",
  4: "bg-primary-soft text-primary border-primary/20",
  5: "bg-primary text-primary-foreground border-primary",
};

export function LevelBadge({ level, className }: { level: Level; className?: string }) {
  return (
    <span
      title={`Level ${level} · ${LEVEL_LABELS[level]}`}
      className={cn(
        "inline-flex h-5 min-w-7 items-center justify-center rounded border px-1.5 font-mono text-[10.5px] font-semibold tabular-nums",
        LEVEL_STYLES[level],
        className,
      )}
    >
      L{level}
    </span>
  );
}

export function SkillRow({ skills, max = 3 }: { skills: string[]; max?: number }) {
  const shown = skills.slice(0, max);
  const rest = skills.length - shown.length;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {shown.map((skill) => (
        <span
          key={skill}
          className="inline-flex items-center whitespace-nowrap rounded-md border border-border bg-secondary/70 px-1.5 py-0.5 text-[11px] font-medium text-foreground/85"
        >
          {skill}
        </span>
      ))}
      {rest > 0 && (
        <Tip label={skills.slice(max).join(", ")}>
          <span className="cursor-default font-mono text-[10.5px] font-medium text-muted-foreground">+{rest}</span>
        </Tip>
      )}
    </div>
  );
}

export function RelationChip({
  assigned,
  role,
  optional,
  onClick,
}: {
  assigned: Person | undefined;
  role: Role;
  optional?: boolean;
  onClick: () => void;
}) {
  if (!assigned) {
    if (optional) {
      return (
        <button
          type="button"
          onClick={onClick}
          className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-border/70 bg-transparent px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          Optional
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-dashed border-warning/50 bg-warning-soft/70 px-2 text-[11px] font-medium text-warning transition-colors hover:border-warning hover:bg-warning-soft"
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" />
        Assign {role}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className="group inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-border/60 bg-card px-1.5 pr-2 text-left transition-colors hover:border-input hover:bg-secondary/60"
      title={`Change ${role} (${assigned.name})`}
    >
      <Avatar name={assigned.name} size="xs" className="h-5 w-5 text-[8.5px]" />
      <span className="max-w-[84px] truncate text-[12px] font-medium text-foreground">{firstName(assigned.name)}</span>
      <Pencil className="h-2.5 w-2.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  );
}

export function StatusBadge({ issues }: { issues: Role[] }) {
  if (issues.length === 0) {
    return (
      <Badge variant="default">
        <Check className="h-3 w-3" /> Covered
      </Badge>
    );
  }
  if (issues.length > 1) {
    return <Badge variant="destructive">Needs both</Badge>;
  }
  return <Badge variant="warning">Needs {issues[0]}</Badge>;
}

export function CoverageRing({
  pct,
  size = 38,
  stroke = 4,
  showLabel = true,
  className,
}: {
  pct: number;
  size?: number;
  stroke?: number;
  showLabel?: boolean;
  className?: string;
}) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const strokeColor =
    pct >= 90 ? "var(--primary)" : pct >= 70 ? "var(--warning)" : "var(--destructive)";
  return (
    <div
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--border)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - Math.min(100, Math.max(0, pct)) / 100)}
          style={{ transition: "stroke-dashoffset 0.5s cubic-bezier(0.16, 1, 0.3, 1)" }}
        />
      </svg>
      {showLabel && (
        <span className="absolute font-mono text-[10px] font-semibold tabular-nums text-foreground">{pct}</span>
      )}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  tone = "default",
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: "default" | "primary" | "warning";
}) {
  return (
    <div className="surface-card rounded-xl border border-border bg-card p-4 transition-colors hover:border-input">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-medium text-muted-foreground">{label}</p>
        {icon && <span className="text-muted-foreground">{icon}</span>}
      </div>
      <p className="mt-2 font-display text-2xl font-semibold tracking-tight tabular-nums text-foreground">{value}</p>
      {sub && (
        <p
          className={cn(
            "mt-1 text-[12px]",
            tone === "warning" ? "font-medium text-warning" : tone === "primary" ? "font-medium text-primary" : "text-muted-foreground",
          )}
        >
          {sub}
        </p>
      )}
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  className,
}: {
  options: { value: T; label: React.ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div className={cn("inline-flex items-center gap-0.5 rounded-lg border border-border/70 bg-secondary p-0.5", className)}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-all",
              size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-[13px]",
              active ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function ScoreBars({ parts }: { parts: ScoreParts }) {
  const defs: [string, number][] = [
    ["Skill", parts.skill],
    ["Location", parts.location],
    ["Level", parts.level],
    ["Capacity", parts.capacity],
  ];
  return (
    <div className="hidden items-end gap-1 sm:flex">
      {defs.map(([label, v]) => (
        <Tip key={label} label={`${label}: ${Math.round(v * 100)}%`}>
          <div className="flex h-7 w-2.5 items-end rounded-[2px] bg-secondary">
            <div
              className="w-full rounded-[2px] bg-primary/80 transition-all duration-300"
              style={{ height: `${Math.max(12, Math.round(v * 100))}%` }}
            />
          </div>
        </Tip>
      ))}
    </div>
  );
}
