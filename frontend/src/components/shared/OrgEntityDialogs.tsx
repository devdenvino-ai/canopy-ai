import { useEffect, useState } from "react";
import type { OrgSnapshot } from "@/lib/types";
import { useCreateDepartment, useCreateTribe } from "@/lib/queries";
import { useUIState } from "@/lib/ui-state";
import { cn, DEPT_COLOR_SWATCHES } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function OrgEntityDialogs({ snapshot }: { snapshot: OrgSnapshot }) {
  const { createDeptOpen, setCreateDeptOpen, createTribeDeptId, closeCreateTribe } = useUIState();
  const createDept = useCreateDepartment();
  const createTribe = useCreateTribe();

  const [deptName, setDeptName] = useState("");
  const [deptColor, setDeptColor] = useState(DEPT_COLOR_SWATCHES[0]);
  const [deptLeadId, setDeptLeadId] = useState("none");

  const [tribeName, setTribeName] = useState("");
  const [tribeDeptId, setTribeDeptId] = useState(snapshot.departments[0]?.id ?? "");
  const [tribeLeadId, setTribeLeadId] = useState("none");

  useEffect(() => {
    if (createTribeDeptId !== null) {
      setTribeDeptId(createTribeDeptId || snapshot.departments[0]?.id || "");
    }
  }, [createTribeDeptId, snapshot.departments]);

  const submitDept = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim()) return;
    createDept.mutate(
      {
        name: deptName.trim(),
        color: deptColor,
        leadId: deptLeadId === "none" ? null : deptLeadId,
      },
      {
        onSuccess: () => {
          setDeptName("");
          setDeptLeadId("none");
          setCreateDeptOpen(false);
        },
      },
    );
  };

  const submitTribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tribeName.trim() || !tribeDeptId) return;
    createTribe.mutate(
      {
        name: tribeName.trim(),
        departmentId: tribeDeptId,
        leadId: tribeLeadId === "none" ? null : tribeLeadId,
      },
      {
        onSuccess: () => {
          setTribeName("");
          setTribeLeadId("none");
          closeCreateTribe();
        },
      },
    );
  };

  return (
    <>
      <Dialog open={createDeptOpen} onOpenChange={setCreateDeptOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create department</DialogTitle>
            <DialogDescription>New departments start with balanced mentor and reviewer rule stacks.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitDept}>
            <div className="space-y-4 px-6 pb-5">
              <div className="space-y-1.5">
                <Label htmlFor="dept-name">Department name</Label>
                <Input id="dept-name" value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="Platform Security" required />
              </div>
              <div className="space-y-1.5">
                <Label>Accent color</Label>
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {DEPT_COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setDeptColor(swatch)}
                      className={cn(
                        "h-7 w-7 cursor-pointer rounded-full border-2 transition-transform hover:scale-105",
                        deptColor === swatch ? "border-foreground scale-110" : "border-transparent",
                      )}
                      style={{ backgroundColor: swatch }}
                      aria-label={`Color ${swatch}`}
                    />
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Department lead (optional)</Label>
                <Select value={deptLeadId} onValueChange={setDeptLeadId}>
                  <SelectTrigger>
                    <SelectValue placeholder="No lead assigned" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No lead assigned</SelectItem>
                    {snapshot.people.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} (L{p.level})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateDeptOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createDept.isPending}>
                {createDept.isPending ? "Creating…" : "Create department"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={createTribeDeptId !== null} onOpenChange={(o) => !o && closeCreateTribe()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create tribe</DialogTitle>
            <DialogDescription>Add a new tribe inside an existing department.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitTribe}>
            <div className="space-y-4 px-6 pb-5">
              <div className="space-y-1.5">
                <Label>Department</Label>
                <Select value={tribeDeptId} onValueChange={setTribeDeptId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select department" />
                  </SelectTrigger>
                  <SelectContent>
                    {snapshot.departments.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tribe-name">Tribe name</Label>
                <Input id="tribe-name" value={tribeName} onChange={(e) => setTribeName(e.target.value)} placeholder="Core Infrastructure" required />
              </div>
              <div className="space-y-1.5">
                <Label>Tribe lead (optional)</Label>
                <Select value={tribeLeadId} onValueChange={setTribeLeadId}>
                  <SelectTrigger>
                    <SelectValue placeholder="No lead assigned" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No lead assigned</SelectItem>
                    {snapshot.people.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} (L{p.level})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeCreateTribe}>Cancel</Button>
              <Button type="submit" disabled={createTribe.isPending}>
                {createTribe.isPending ? "Creating…" : "Create tribe"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
