import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import type { OrgSnapshot } from "@/lib/types";
import { useApplyAutoMatch, useAutoMatchPreview } from "@/lib/queries";
import { useUIState } from "@/lib/ui-state";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { LevelBadge } from "./primitives";

export function AutoMatchDialog({ snapshot }: { snapshot: OrgSnapshot }) {
  const { autoMatchOpen, autoMatchDeptId, closeAutoMatch } = useUIState();
  const [deptId, setDeptId] = useState<string>("all");
  const [roleScope, setRoleScope] = useState<"both" | "mentor" | "reviewer">("both");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (autoMatchOpen) {
      setDeptId(autoMatchDeptId ?? "all");
    }
  }, [autoMatchOpen, autoMatchDeptId]);

  const previewQuery = useAutoMatchPreview(autoMatchOpen, deptId === "all" ? undefined : deptId, roleScope);
  const applyMutation = useApplyAutoMatch();

  const items = previewQuery.data?.items ?? [];

  useEffect(() => {
    if (previewQuery.data) {
      setSelected(new Set(previewQuery.data.items.map((i) => `${i.person.id}:${i.role}`)));
    }
  }, [previewQuery.data]);

  const toggleKey = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleApply = () => {
    const assignments = items
      .filter((i) => selected.has(`${i.person.id}:${i.role}`))
      .map((i) => ({ personId: i.person.id, role: i.role, targetId: i.proposed.id }));
    if (assignments.length === 0) return;
    applyMutation.mutate(assignments, {
      onSuccess: () => closeAutoMatch(),
    });
  };

  return (
    <Dialog open={autoMatchOpen} onOpenChange={(o) => !o && closeAutoMatch()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" /> Auto-Match Open Gaps
          </DialogTitle>
          <DialogDescription>
            Preview capacity-aware proposals across open mentor and reviewer slots before committing atomically.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-6 pb-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <Select value={deptId} onValueChange={setDeptId}>
              <SelectTrigger className="w-52">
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

            <Select value={roleScope} onValueChange={(v) => setRoleScope(v as "both" | "mentor" | "reviewer")}>
              <SelectTrigger className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="both">Mentors & Reviewers</SelectItem>
                <SelectItem value="mentor">Mentors only</SelectItem>
                <SelectItem value="reviewer">Reviewers only</SelectItem>
              </SelectContent>
            </Select>

            <span className="ml-auto font-mono text-[12px] font-medium text-muted-foreground tabular-nums">
              {selected.size} of {items.length} selected
            </span>
          </div>

          <div className="max-h-[340px] space-y-2 overflow-y-auto pr-0.5">
            {previewQuery.isLoading ? (
              <div className="space-y-2">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-lg" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border py-10 text-center">
                <CheckCircle2 className="h-6 w-6 text-primary" />
                <p className="text-sm font-medium text-foreground">All eligible members are covered</p>
                <p className="text-xs text-muted-foreground">No open gaps match the selected scope.</p>
              </div>
            ) : (
              items.map((item) => {
                const key = `${item.person.id}:${item.role}`;
                const checked = selected.has(key);
                return (
                  <div
                    key={key}
                    onClick={() => toggleKey(key)}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors",
                      checked ? "border-primary/40 bg-primary-soft/35" : "border-border bg-card hover:bg-secondary/40",
                    )}
                  >
                    <Checkbox checked={checked} onCheckedChange={() => toggleKey(key)} onClick={(e) => e.stopPropagation()} />
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5">
                        <Avatar name={item.person.name} size="sm" />
                        <span className="text-[13px] font-semibold text-foreground">{item.person.name}</span>
                        <LevelBadge level={item.person.level} />
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      <div className="flex items-center gap-1.5">
                        <Avatar name={item.proposed.name} size="sm" />
                        <span className="text-[13px] font-medium text-foreground">{item.proposed.name}</span>
                      </div>
                      <Badge variant={item.role === "mentor" ? "default" : "warning"} className="capitalize">
                        {item.role}
                      </Badge>
                      {item.relaxed.length > 0 && (
                        <Badge variant="warning">
                          <AlertTriangle className="h-3 w-3" /> relaxed
                        </Badge>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-sm font-semibold tabular-nums text-primary">{item.score}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {item.currentLoad}→{item.currentLoad + 1}/{item.maxCapacity}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={closeAutoMatch}>Cancel</Button>
          <Button disabled={selected.size === 0 || applyMutation.isPending} onClick={handleApply}>
            {applyMutation.isPending ? "Applying…" : `Apply ${selected.size} Assignment${selected.size === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
