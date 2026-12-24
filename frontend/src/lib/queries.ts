import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError, apiFetch } from "./api";
import type {
  AIAdviceResponse,
  AICopilotResponse,
  AIStatusResponse,
  ActivityListResponse,
  AutoMatchPreviewResponse,
  CopilotMessage,
  Department,
  DepartmentRules,
  OrgSnapshot,
  Person,
  ProposalResponse,
  Role,
  RuleItem,
  RuleMetric,
  Tribe,
} from "./types";

export const queryKeys = {
  snapshot: ["org", "snapshot"] as const,
  proposals: (personId: string, role: Role, q: string) => ["proposals", personId, role, q] as const,
  simulate: (personId: string, role: Role, rulesKey: string) => ["proposals", "simulate", personId, role, rulesKey] as const,
  autoMatchPreview: (departmentId: string | undefined, role: "mentor" | "reviewer" | "both") =>
    ["proposals", "auto-match", departmentId ?? "all", role] as const,
  activity: (filters: Record<string, string | number | undefined>) => ["activity", filters] as const,
};

function handleError(err: unknown, fallback: string) {
  const message = err instanceof ApiError ? err.detail : err instanceof Error ? err.message : fallback;
  toast.error(message);
}

function useInvalidateOrg() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: queryKeys.snapshot });
    qc.invalidateQueries({ queryKey: ["proposals"] });
    qc.invalidateQueries({ queryKey: ["activity"] });
  };
}

/* ─────────────────────────── Queries ─────────────────────────── */

export function useOrgSnapshot() {
  return useQuery({
    queryKey: queryKeys.snapshot,
    queryFn: () => apiFetch<OrgSnapshot>("/organization/snapshot"),
    staleTime: 10_000,
  });
}

export function usePersonProposals(personId: string | null, role: Role, q: string) {
  return useQuery({
    queryKey: queryKeys.proposals(personId ?? "", role, q.trim()),
    queryFn: () => {
      const params = new URLSearchParams({ role });
      if (q.trim()) params.set("q", q.trim());
      return apiFetch<ProposalResponse>(`/proposals/${personId}?${params.toString()}`);
    },
    enabled: Boolean(personId),
    staleTime: 5_000,
  });
}

export function useSimulateProposal(
  personId: string | null,
  role: Role,
  overrideRules: Pick<RuleItem, "id" | "enabled" | "metric">[] | null,
) {
  const rulesKey = JSON.stringify(overrideRules ?? "live");
  return useQuery({
    queryKey: queryKeys.simulate(personId ?? "", role, rulesKey),
    queryFn: () =>
      apiFetch<ProposalResponse>("/proposals/simulate", {
        method: "POST",
        body: JSON.stringify({
          personId,
          role,
          overrideRules: overrideRules ?? undefined,
        }),
      }),
    enabled: Boolean(personId),
    placeholderData: (prev) => prev,
  });
}

export function useAutoMatchPreview(
  open: boolean,
  departmentId: string | undefined,
  role: "mentor" | "reviewer" | "both",
) {
  return useQuery({
    queryKey: queryKeys.autoMatchPreview(departmentId, role),
    queryFn: () =>
      apiFetch<AutoMatchPreviewResponse>("/proposals/auto-match/preview", {
        method: "POST",
        body: JSON.stringify({
          departmentId: departmentId && departmentId !== "all" ? departmentId : null,
          role,
        }),
      }),
    enabled: open,
  });
}

export function useActivityLog(filters: {
  tone?: string;
  category?: string;
  q?: string;
  limit?: number;
  offset?: number;
}) {
  return useQuery({
    queryKey: queryKeys.activity(filters),
    queryFn: () => {
      const params = new URLSearchParams();
      if (filters.tone && filters.tone !== "all") params.set("tone", filters.tone);
      if (filters.category && filters.category !== "all") params.set("category", filters.category);
      if (filters.q?.trim()) params.set("q", filters.q.trim());
      params.set("limit", String(filters.limit ?? 50));
      params.set("offset", String(filters.offset ?? 0));
      return apiFetch<ActivityListResponse>(`/activity?${params.toString()}`);
    },
    placeholderData: (prev) => prev,
  });
}

/* ─────────────────────────── Mutations ─────────────────────────── */

export function useAssignRole() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: ({ personId, role, targetId }: { personId: string; role: Role; targetId: string | null }) =>
      apiFetch<{ person: Person; role: Role; targetId: string | null; score: number | null }>(
        `/people/${personId}/assignment`,
        {
          method: "PUT",
          body: JSON.stringify({ role, targetId }),
        },
      ),
    onSuccess: (res, vars) => {
      invalidate();
      if (vars.targetId) {
        toast.success(`Assigned ${vars.role} to ${res.person.name}`, {
          description: res.score !== null ? `Policy match score: ${res.score}` : undefined,
        });
      } else {
        toast.warning(`Cleared ${res.person.name}'s ${vars.role}`);
      }
    },
    onError: (err) => handleError(err, "Failed to update assignment"),
  });
}

export function useToggleRole() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: ({ personId, role }: { personId: string; role: Role }) =>
      apiFetch<Person>(`/people/${personId}/toggle-role`, {
        method: "POST",
        body: JSON.stringify({ role }),
      }),
    onSuccess: (person, vars) => {
      invalidate();
      const on = vars.role === "mentor" ? person.isMentor : person.isReviewer;
      toast[on ? "success" : "info"](
        on ? `${person.name} is now active as a ${vars.role}` : `${person.name} deactivated from ${vars.role} pool`,
      );
    },
    onError: (err) => handleError(err, "Could not update role status"),
  });
}

export function useCreatePerson() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: (payload: {
      name: string;
      email?: string | null;
      title?: string | null;
      tribeId: string;
      level: number;
      location: string;
      skills: string[];
      isMentor: boolean;
      isReviewer: boolean;
    }) =>
      apiFetch<Person>("/people", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (person) => {
      invalidate();
      toast.success(`Added ${person.name} to the organization`);
    },
    onError: (err) => handleError(err, "Failed to create member"),
  });
}

export function useUpdatePerson() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: ({
      personId,
      patch,
    }: {
      personId: string;
      patch: Partial<{
        name: string;
        email: string | null;
        title: string | null;
        tribeId: string;
        level: number;
        location: string;
        skills: string[];
        isMentor: boolean;
        isReviewer: boolean;
      }>;
    }) =>
      apiFetch<Person>(`/people/${personId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: (person) => {
      invalidate();
      toast.success(`Saved profile for ${person.name}`);
    },
    onError: (err) => handleError(err, "Failed to update profile"),
  });
}

export function useDeletePerson() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: (personId: string) =>
      apiFetch<void>(`/people/${personId}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidate();
      toast.warning("Member removed from workspace");
    },
    onError: (err) => handleError(err, "Failed to delete member"),
  });
}

export function useCreateDepartment() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: (payload: { name: string; color: string; leadId?: string | null }) =>
      apiFetch<Department>("/departments", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (dept) => {
      invalidate();
      toast.success(`Created department ${dept.name}`);
    },
    onError: (err) => handleError(err, "Failed to create department"),
  });
}

export function useCreateTribe() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: (payload: { name: string; departmentId: string; leadId?: string | null }) =>
      apiFetch<Tribe>("/tribes", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (tribe) => {
      invalidate();
      toast.success(`Created tribe ${tribe.name}`);
    },
    onError: (err) => handleError(err, "Failed to create tribe"),
  });
}

export function useAddRule() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: ({ deptId, role, metric }: { deptId: string; role: Role; metric: RuleMetric }) =>
      apiFetch<RuleItem>(`/departments/${deptId}/rules`, {
        method: "POST",
        body: JSON.stringify({ role, enabled: true, metric }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success("Rule added to policy stack");
    },
    onError: (err) => handleError(err, "Failed to add rule"),
  });
}

export function useUpdateRule() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: ({
      deptId,
      ruleId,
      patch,
    }: {
      deptId: string;
      ruleId: string;
      patch: { enabled?: boolean; metric?: RuleMetric };
    }) =>
      apiFetch<RuleItem>(`/departments/${deptId}/rules/${ruleId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      invalidate();
    },
    onError: (err) => handleError(err, "Failed to update rule"),
  });
}

export function useDeleteRule() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: ({ deptId, ruleId }: { deptId: string; ruleId: string }) =>
      apiFetch<void>(`/departments/${deptId}/rules/${ruleId}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidate();
      toast.warning("Rule removed from policy stack");
    },
    onError: (err) => handleError(err, "Failed to remove rule"),
  });
}

export function useCopyRules() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: ({ deptId, fromDeptId, role }: { deptId: string; fromDeptId: string; role: Role }) =>
      apiFetch<DepartmentRules>(`/departments/${deptId}/rules/copy`, {
        method: "POST",
        body: JSON.stringify({ fromDeptId, role }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success("Policy rules copied");
    },
    onError: (err) => handleError(err, "Failed to copy rules"),
  });
}

export function useReorderRules() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: ({ deptId, role, ruleIds }: { deptId: string; role: Role; ruleIds: string[] }) =>
      apiFetch<DepartmentRules>(`/departments/${deptId}/rules/reorder`, {
        method: "PUT",
        body: JSON.stringify({ role, ruleIds }),
      }),
    onSuccess: () => {
      invalidate();
    },
    onError: (err) => handleError(err, "Failed to reorder rules"),
  });
}

export function useApplyAutoMatch() {
  const invalidate = useInvalidateOrg();
  return useMutation({
    mutationFn: (assignments: { personId: string; role: Role; targetId: string }[]) =>
      apiFetch<{ appliedCount: number }>("/proposals/auto-match/apply", {
        method: "POST",
        body: JSON.stringify({ assignments }),
      }),
    onSuccess: (res) => {
      invalidate();
      toast.success(`Applied ${res.appliedCount} auto-matched assignment${res.appliedCount === 1 ? "" : "s"}`);
    },
    onError: (err) => handleError(err, "Failed to apply auto-match batch"),
  });
}

export function useResetDemo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<OrgSnapshot>("/admin/reset-demo", { method: "POST" }),
    onSuccess: (snapshot) => {
      qc.setQueryData(queryKeys.snapshot, snapshot);
      qc.invalidateQueries({ queryKey: ["proposals"] });
      qc.invalidateQueries({ queryKey: ["activity"] });
      toast.info("Workspace restored to baseline seed data");
    },
    onError: (err) => handleError(err, "Failed to reset workspace"),
  });
}

/* ─────────────────────────── Hybrid AI (Google ADK) ─────────────────────────── */

export function useAIStatus(enabled = true) {
  return useQuery({
    queryKey: ["ai", "status"] as const,
    queryFn: () => apiFetch<AIStatusResponse>("/ai/status"),
    enabled,
    staleTime: 15_000,
  });
}

export function usePersonAIAdvice() {
  return useMutation({
    mutationFn: ({ personId, role, contextNote }: { personId: string; role: Role; contextNote?: string }) =>
      apiFetch<AIAdviceResponse>(`/ai/advise/${personId}`, {
        method: "POST",
        body: JSON.stringify({ role, contextNote: contextNote?.trim() || null }),
      }),
    onError: (err) => handleError(err, "AI advisor request failed"),
  });
}

export function useAICopilot() {
  return useMutation({
    mutationFn: ({
      message,
      history,
      departmentId,
    }: {
      message: string;
      history: CopilotMessage[];
      departmentId?: string | null;
    }) =>
      apiFetch<AICopilotResponse>("/ai/copilot", {
        method: "POST",
        body: JSON.stringify({ message, history, departmentId: departmentId ?? null }),
      }),
    onError: (err) => handleError(err, "AI Copilot request failed"),
  });
}

