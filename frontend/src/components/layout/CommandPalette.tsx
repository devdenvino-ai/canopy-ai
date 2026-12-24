import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Building2,
  GraduationCap,
  History,
  Moon,
  Network,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  UserPlus,
  Users,
} from "lucide-react";
import type { OrgSnapshot } from "@/lib/types";
import { deptOf, tribeOf } from "@/lib/org-helpers";
import { useUIState } from "@/lib/ui-state";
import { useTheme } from "@/components/theme-provider";
import { Avatar } from "@/components/ui/avatar";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { LevelBadge } from "@/components/shared/primitives";

export function CommandPalette({ snapshot }: { snapshot: OrgSnapshot }) {
  const { commandOpen, setCommandOpen, openPerson, setAddMemberOpen, openAutoMatch, setCreateDeptOpen, openCopilot } = useUIState();
  const { resolvedTheme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen(!commandOpen);
      } else if (e.key === "/" && !inInput && !commandOpen) {
        e.preventDefault();
        setCommandOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commandOpen, setCommandOpen]);

  const run = (fn: () => void) => {
    setCommandOpen(false);
    fn();
  };

  return (
    <CommandDialog open={commandOpen} onOpenChange={setCommandOpen}>
      <CommandInput placeholder="Search people, departments, pages, or actions…" />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>

        <CommandGroup heading="Quick Actions">
          <CommandItem onSelect={() => run(() => openCopilot())}>
            <Sparkles className="h-4 w-4 text-primary" />
            <span>Open AI Copilot (Google ADK)</span>
          </CommandItem>
          <CommandItem onSelect={() => run(() => setAddMemberOpen(true))}>
            <UserPlus className="h-4 w-4 text-primary" />
            <span>Add new member</span>
          </CommandItem>
          <CommandItem onSelect={() => run(() => openAutoMatch())}>
            <Sparkles className="h-4 w-4 text-primary" />
            <span>Auto-Match open gaps</span>
          </CommandItem>
          <CommandItem onSelect={() => run(() => setCreateDeptOpen(true))}>
            <Building2 className="h-4 w-4 text-muted-foreground" />
            <span>Create department</span>
          </CommandItem>
          <CommandItem onSelect={() => run(toggleTheme)}>
            {resolvedTheme === "dark" ? <Sun className="h-4 w-4 text-muted-foreground" /> : <Moon className="h-4 w-4 text-muted-foreground" />}
            <span>Toggle {resolvedTheme === "dark" ? "light" : "dark"} mode</span>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Pages">
          <CommandItem onSelect={() => run(() => navigate({ to: "/" }))}>
            <Network className="h-4 w-4 text-muted-foreground" /> Organization
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate({ to: "/members" }))}>
            <Users className="h-4 w-4 text-muted-foreground" /> Members
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate({ to: "/relationships" }))}>
            <Share2 className="h-4 w-4 text-muted-foreground" /> Relationships
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate({ to: "/mentors" }))}>
            <GraduationCap className="h-4 w-4 text-muted-foreground" /> Mentors & Reviewers
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate({ to: "/rules" }))}>
            <SlidersHorizontal className="h-4 w-4 text-muted-foreground" /> Proposal Rules
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate({ to: "/activity" }))}>
            <History className="h-4 w-4 text-muted-foreground" /> Activity Log
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Departments (Rules)">
          {snapshot.departments.map((d) => (
            <CommandItem
              key={d.id}
              value={`department ${d.name}`}
              onSelect={() => run(() => navigate({ to: "/rules", search: { dept: d.id, role: "mentor" } }))}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
              <span>{d.name}</span>
              <span className="ml-auto text-xs text-muted-foreground">Rules</span>
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="People">
          {snapshot.people.map((p) => {
            const dept = deptOf(snapshot, p);
            const tribe = tribeOf(snapshot, p);
            return (
              <CommandItem
                key={p.id}
                value={`${p.name} ${p.location} ${tribe?.name ?? ""} ${dept?.name ?? ""} ${p.skills.join(" ")}`}
                onSelect={() => run(() => openPerson(p.id))}
              >
                <Avatar name={p.name} size="sm" />
                <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                <span className="hidden text-xs text-muted-foreground sm:inline">{tribe?.name}</span>
                <LevelBadge level={p.level} />
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
