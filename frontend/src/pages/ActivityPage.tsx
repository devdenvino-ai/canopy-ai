import { useState } from "react";
import { ChevronLeft, ChevronRight, History, Search } from "lucide-react";
import { useActivityLog } from "@/lib/queries";
import { cn, formatTimestamp, timeAgo } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { SegmentedControl } from "@/components/shared/primitives";

const PAGE_SIZE = 25;

export function ActivityPage() {
  const [tone, setTone] = useState("all");
  const [category, setCategory] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);

  const query = useActivityLog({
    tone,
    category,
    q,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4 animate-panel">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2.5 border-b border-border p-4">
          <div className="relative min-w-[200px] max-w-xs flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
              placeholder="Search audit events…"
              className="h-9 pl-8"
            />
          </div>

          <SegmentedControl
            size="sm"
            value={tone}
            onChange={(v) => {
              setTone(v);
              setPage(0);
            }}
            options={[
              { value: "all", label: "All" },
              { value: "success", label: "Success" },
              { value: "info", label: "Info" },
              { value: "warn", label: "Warning" },
            ]}
          />

          <Select
            value={category}
            onValueChange={(v) => {
              setCategory(v);
              setPage(0);
            }}
          >
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              <SelectItem value="assignment">Assignments</SelectItem>
              <SelectItem value="role">Roles</SelectItem>
              <SelectItem value="member">Members</SelectItem>
              <SelectItem value="rule">Rules</SelectItem>
              <SelectItem value="organization">Organization</SelectItem>
              <SelectItem value="system">System</SelectItem>
            </SelectContent>
          </Select>

          <Badge variant="neutral" className="ml-auto font-mono tabular-nums">
            {total} events
          </Badge>
        </div>

        <div className="divide-y divide-border">
          {query.isLoading ? (
            <div className="space-y-3 p-4">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="py-14 text-center">
              <History className="mx-auto h-6 w-6 text-muted-foreground" />
              <p className="mt-2 text-sm font-semibold">No activity matches your filters</p>
            </div>
          ) : (
            items.map((entry) => (
              <div key={entry.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5 transition-colors hover:bg-secondary/40">
                <span
                  className={cn(
                    "h-2 w-2 shrink-0 rounded-full",
                    entry.tone === "success" ? "bg-primary" : entry.tone === "warn" ? "bg-warning" : "bg-sky-500",
                  )}
                />
                <p className="min-w-[220px] flex-1 text-[13.5px] text-foreground">{entry.text}</p>
                <Badge variant="neutral" className="capitalize">
                  {entry.category}
                </Badge>
                <div className="text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                  <p>{timeAgo(entry.createdAt)}</p>
                  <p className="text-[10px] opacity-80">{formatTimestamp(entry.createdAt)}</p>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-[12.5px] text-muted-foreground">
          <span className="tabular-nums">
            Page {page + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-1">
            <Button size="icon-xs" variant="outline" disabled={page <= 0} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <Button size="icon-xs" variant="outline" disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)}>
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
