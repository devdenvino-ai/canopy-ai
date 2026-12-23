import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import type { Level, OrgSnapshot } from "@/lib/types";
import { useCreatePerson } from "@/lib/queries";
import { useUIState } from "@/lib/ui-state";
import { LEVEL_LABELS } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

export function PersonFormDialog({ snapshot }: { snapshot: OrgSnapshot }) {
  const { addMemberOpen, setAddMemberOpen } = useUIState();
  const createPerson = useCreatePerson();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [title, setTitle] = useState("");
  const [tribeId, setTribeId] = useState(snapshot.tribes[0]?.id ?? "");
  const [level, setLevel] = useState("2");
  const [location, setLocation] = useState("London");
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState("");
  const [isMentor, setIsMentor] = useState(false);
  const [isReviewer, setIsReviewer] = useState(false);

  useEffect(() => {
    if (addMemberOpen && !tribeId && snapshot.tribes[0]) {
      setTribeId(snapshot.tribes[0].id);
    }
  }, [addMemberOpen, tribeId, snapshot.tribes]);

  const reset = () => {
    setName("");
    setEmail("");
    setTitle("");
    setLevel("2");
    setLocation("London");
    setSkills([]);
    setSkillInput("");
    setIsMentor(false);
    setIsReviewer(false);
  };

  const addSkill = () => {
    const val = skillInput.trim();
    if (!val) return;
    if (!skills.some((s) => s.toLowerCase() === val.toLowerCase())) setSkills((prev) => [...prev, val]);
    setSkillInput("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !tribeId || !location.trim()) return;
    createPerson.mutate(
      {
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
      {
        onSuccess: () => {
          reset();
          setAddMemberOpen(false);
        },
      },
    );
  };

  return (
    <Dialog open={addMemberOpen} onOpenChange={setAddMemberOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add organization member</DialogTitle>
          <DialogDescription>Create a new member record in PostgreSQL and assign them to a tribe.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <div className="space-y-4 px-6 pb-5">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="add-name">Full name</Label>
                <Input id="add-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Rivera" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="add-email">Work email</Label>
                <Input id="add-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="alex.rivera@canopy.io" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="add-title">Title</Label>
                <Input id="add-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Software Engineer II" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="add-location">Location</Label>
                <Input id="add-location" value={location} onChange={(e) => setLocation(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label>Tribe</Label>
                <Select value={tribeId} onValueChange={setTribeId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select tribe" />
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
                  placeholder="TypeScript, Go, Figma…"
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
              {skills.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {skills.map((s) => (
                    <span key={s} className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-0.5 text-xs font-medium">
                      {s}
                      <button type="button" onClick={() => setSkills((p) => p.filter((x) => x !== s))} className="cursor-pointer text-muted-foreground hover:text-destructive">
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-3 rounded-lg border border-border bg-secondary/40 p-3.5 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="add-mentor" className="cursor-pointer">Active Mentor</Label>
                <Switch id="add-mentor" checked={isMentor} onCheckedChange={setIsMentor} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="add-reviewer" className="cursor-pointer">Active Reviewer</Label>
                <Switch id="add-reviewer" checked={isReviewer} onCheckedChange={setIsReviewer} />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAddMemberOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createPerson.isPending}>
              {createPerson.isPending ? "Creating…" : "Create member"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
