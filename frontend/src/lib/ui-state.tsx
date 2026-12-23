import React, { createContext, useContext, useState } from "react";
import type { Role } from "@/lib/types";

type PersonSheetTab = Role | "profile";

interface UIStateValue {
  personSheet: { id: string; tab: PersonSheetTab } | null;
  openPerson: (id: string, tab?: PersonSheetTab) => void;
  closePerson: () => void;
  addMemberOpen: boolean;
  setAddMemberOpen: (open: boolean) => void;
  autoMatchOpen: boolean;
  autoMatchDeptId: string | undefined;
  openAutoMatch: (deptId?: string) => void;
  closeAutoMatch: () => void;
  createDeptOpen: boolean;
  setCreateDeptOpen: (open: boolean) => void;
  createTribeDeptId: string | null;
  openCreateTribe: (deptId?: string) => void;
  closeCreateTribe: () => void;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
}

const UIStateContext = createContext<UIStateValue | null>(null);

export function UIStateProvider({ children }: { children: React.ReactNode }) {
  const [personSheet, setPersonSheet] = useState<{ id: string; tab: PersonSheetTab } | null>(null);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [autoMatchState, setAutoMatchState] = useState<{ open: boolean; deptId?: string }>({ open: false });
  const [createDeptOpen, setCreateDeptOpen] = useState(false);
  const [createTribeDeptId, setCreateTribeDeptId] = useState<string | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);

  return (
    <UIStateContext.Provider
      value={{
        personSheet,
        openPerson: (id, tab = "mentor") => setPersonSheet({ id, tab }),
        closePerson: () => setPersonSheet(null),
        addMemberOpen,
        setAddMemberOpen,
        autoMatchOpen: autoMatchState.open,
        autoMatchDeptId: autoMatchState.deptId,
        openAutoMatch: (deptId) => setAutoMatchState({ open: true, deptId }),
        closeAutoMatch: () => setAutoMatchState({ open: false }),
        createDeptOpen,
        setCreateDeptOpen,
        createTribeDeptId,
        openCreateTribe: (deptId = "") => setCreateTribeDeptId(deptId),
        closeCreateTribe: () => setCreateTribeDeptId(null),
        commandOpen,
        setCommandOpen,
      }}
    >
      {children}
    </UIStateContext.Provider>
  );
}

export function useUIState() {
  const ctx = useContext(UIStateContext);
  if (!ctx) throw new Error("useUIState must be used inside UIStateProvider");
  return ctx;
}
