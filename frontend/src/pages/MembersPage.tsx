import { useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCog,
} from "lucide-react";
import type { Person } from "@/lib/types";
import { deptOf, personById, personIssues, tribeOf } from "@/lib/org-helpers";
import { useDeletePerson, useOrgSnapshot } from "@/lib/queries";
import { useUIState } from "@/lib/ui-state";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeptGraph } from "@/components/shared/DeptGraph";
import { LevelBadge, RelationChip, SegmentedControl, SkillRow, StatusBadge } from "@/components/shared/primitives";

export function MembersPage() {
  const { data: snapshot } = useOrgSnapshot();
  const { openPerson, setAddMemberOpen, openAutoMatch } = useUIState();
  const deletePerson = useDeletePerson();
  const navigate = useNavigate();
  const search = useSearch({ from: "/members" });

  const view = search.view ?? "table";
  const status = search.status ?? "all";
  const deptId = search.dept ?? "all";

  const [q, setQ] = useState("");
  const [tribeId, setTribeId] = useState("all");
  const [levelFilter, setLevelFilter] = useState("all");
  const [sorting, setSorting] = useState<SortingState>([{ id: "name", desc: false }]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [graphDeptId, setGraphDeptId] = useState<string>("");

  const filteredData = useMemo(() => {
    if (!snapshot) return [];
    const needle = q.trim().toLowerCase();
    return snapshot.people.filter((p) => {
      const dept = deptOf(snapshot, p);
      const tribe = tribeOf(snapshot, p);
      if (deptId !== "all" && dept?.id !== deptId) return false;
      if (tribeId !== "all" && p.tribeId !== tribeId) return false;
      if (levelFilter !== "all" && String(p.level) !== levelFilter) return false;
      const issues = personIssues(p);
      if (status === "gaps" && issues.length === 0) return false;
      if (status === "covered" && issues.length > 0) return false;
      if (needle) {
        const hay = [p.name, p.email ?? "", p.title ?? "", p.location, dept?.name ?? "", tribe?.name ?? "", ...p.skills];
        if (!hay.some((s) => s.toLowerCase().includes(needle))) return false;
      }
      return true;
    });
  }, [snapshot, q, deptId, tribeId, levelFilter, status]);

  const columns = useMemo<ColumnDef<Person>[]>(() => {
    if (!snapshot) return [];
    return [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            Member <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: ({ row }) => {
          const p = row.original;
          const dept = deptOf(snapshot, p);
          const tribe = tribeOf(snapshot, p);
          return (
            <div className="flex items-center gap-2.5">
              <Avatar name={p.name} size="md" />
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => openPerson(p.id)}
                  className="block max-w-[200px] cursor-pointer truncate text-left text-[13.5px] font-semibold text-foreground hover:text-primary"
                >
                  {p.name}
                </button>
                <p className="flex items-center gap-1.5 truncate text-[11.5px] text-muted-foreground">
                  {dept && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: dept.color }} />}
                  {tribe?.name} · {dept?.name}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "level",
        header: ({ column }) => (
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            Level <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: ({ row }) => <LevelBadge level={row.original.level} />,
      },
      {
        accessorKey: "location",
        header: ({ column }) => (
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            Location <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: ({ row }) => <span className="text-[12.5px] text-muted-foreground">{row.original.location}</span>,
      },
      {
        id: "skills",
        header: "Skills",
        cell: ({ row }) => <SkillRow skills={row.original.skills} max={3} />,
      },
      {
        id: "mentor",
        header: "Mentor",
        cell: ({ row }) => (
          <RelationChip
            assigned={personById(snapshot, row.original.mentorId)}
            role="mentor"
            optional={row.original.level === 5}
            onClick={() => openPerson(row.original.id, "mentor")}
          />
        ),
      },
      {
        id: "reviewer",
        header: "Reviewer",
        cell: ({ row }) => (
          <RelationChip
            assigned={personById(snapshot, row.original.reviewerId)}
            role="reviewer"
            onClick={() => openPerson(row.original.id, "reviewer")}
          />
        ),
      },
      {
        id: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge issues={personIssues(row.original)} />,
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="text-right">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon-xs" variant="ghost" aria-label={`Actions for ${p.name}`}>
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => openPerson(p.id, "mentor")}>
                    <UserCog className="h-3.5 w-3.5" /> Manage assignments
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => openPerson(p.id, "profile")}>
                    Edit profile
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive data-[highlighted]:text-destructive"
                    onClick={() => deletePerson.mutate(p.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete member
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ];
  }, [snapshot, openPerson, deletePerson]);

  const table = useReactTable({
    data: filteredData,
    columns,
    state: { sorting, columnVisibility },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 15 } },
  });

  if (!snapshot) return null;

  const tribeOptions = snapshot.tribes.filter((t) => deptId === "all" || t.departmentId === deptId);
  const activeGraphDept = snapshot.departments.find((d) => d.id === graphDeptId) ?? snapshot.departments[0];

  const updateSearch = (patch: Partial<{ view: "table" | "graph"; dept: string; status: "all" | "gaps" | "covered" }>) => {
    navigate({
      to: "/members",
      search: {
        view: patch.view ?? view,
        dept: patch.dept ?? (deptId === "all" ? undefined : deptId),
        status: patch.status ?? (status === "all" ? undefined : status),
      },
    });
  };

  return (
    <div className="space-y-4 animate-panel">
      {/* Top controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          value={view}
          onChange={(v) => updateSearch({ view: v })}
          options={[
            { value: "table", label: "Data Table" },
            { value: "graph", label: "Org Graph" },
          ]}
        />

        <div className="flex items-center gap-2">
          {snapshot.summary.openAssignments > 0 && (
            <Button size="sm" variant="outline" onClick={() => openAutoMatch(deptId === "all" ? undefined : deptId)}>
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Auto-Match
            </Button>
          )}
          <Button size="sm" onClick={() => setAddMemberOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Add member
          </Button>
        </div>
      </div>

      {view === "table" ? (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-3.5">
            <div className="relative min-w-[200px] max-w-xs flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  table.setPageIndex(0);
                }}
                placeholder="Search name, skill, email, city…"
                className="h-9 pl-8"
              />
            </div>

            <Select
              value={deptId}
              onValueChange={(v) => {
                updateSearch({ dept: v === "all" ? undefined : v });
                setTribeId("all");
                table.setPageIndex(0);
              }}
            >
              <SelectTrigger className="w-44">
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

            <Select
              value={tribeId}
              onValueChange={(v) => {
                setTribeId(v);
                table.setPageIndex(0);
              }}
            >
              <SelectTrigger className="w-36">
                <SelectValue placeholder="All tribes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All tribes</SelectItem>
                {tribeOptions.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={levelFilter}
              onValueChange={(v) => {
                setLevelFilter(v);
                table.setPageIndex(0);
              }}
            >
              <SelectTrigger className="w-24">
                <SelectValue placeholder="Levels" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All levels</SelectItem>
                {[1, 2, 3, 4, 5].map((lv) => (
                  <SelectItem key={lv} value={String(lv)}>
                    L{lv}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <SegmentedControl
              size="sm"
              value={status}
              onChange={(v) => {
                updateSearch({ status: v });
                table.setPageIndex(0);
              }}
              options={[
                { value: "all", label: "All" },
                { value: "gaps", label: "Gaps" },
                { value: "covered", label: "Covered" },
              ]}
            />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="ml-auto shrink-0">
                  <Columns3 className="h-3.5 w-3.5" /> Columns
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Toggle columns</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {table
                  .getAllColumns()
                  .filter((col) => col.getCanHide() && col.id !== "actions" && col.id !== "name")
                  .map((col) => (
                    <DropdownMenuCheckboxItem
                      key={col.id}
                      className="capitalize"
                      checked={col.getIsVisible()}
                      onCheckedChange={(v) => col.toggleVisibility(Boolean(v))}
                    >
                      {col.id}
                    </DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id} className="hover:bg-transparent">
                  {hg.headers.map((header) => (
                    <TableHead key={header.id}>
                      {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="py-12 text-center">
                    <p className="text-sm font-medium text-foreground">No members match your filters</p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-3"
                      onClick={() => {
                        setQ("");
                        setTribeId("all");
                        setLevelFilter("all");
                        updateSearch({ dept: undefined, status: "all" });
                      }}
                    >
                      Clear filters
                    </Button>
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[12.5px] text-muted-foreground">
            <span className="tabular-nums">
              Showing <strong className="font-medium text-foreground">{filteredData.length}</strong> of{" "}
              <strong className="font-medium text-foreground">{snapshot.people.length}</strong> members
            </span>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span>Rows</span>
                <Select
                  value={String(table.getState().pagination.pageSize)}
                  onValueChange={(v) => table.setPageSize(Number(v))}
                >
                  <SelectTrigger className="h-8 w-[68px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[10, 15, 25, 50].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <span className="font-mono text-[12px] tabular-nums">
                Page {table.getState().pagination.pageIndex + 1} / {Math.max(1, table.getPageCount())}
              </span>
              <div className="flex items-center gap-1">
                <Button size="icon-xs" variant="outline" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon-xs" variant="outline" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Select value={activeGraphDept.id} onValueChange={setGraphDeptId}>
              <SelectTrigger className="w-56">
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
            <Badge variant="neutral">
              {(() => {
                const count = snapshot.tribes.filter((t) => t.departmentId === activeGraphDept.id).length;
                return `${count} ${count === 1 ? "tribe" : "tribes"}`;
              })()}
            </Badge>
          </div>
          <DeptGraph snapshot={snapshot} dept={activeGraphDept} />
        </Card>
      )}
    </div>
  );
}
