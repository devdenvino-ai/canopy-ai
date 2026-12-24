export type Role = "mentor" | "reviewer";
export type Level = 1 | 2 | 3 | 4 | 5;
export type RuleFactor = "skill" | "location" | "level" | "capacity";
export type ActivityTone = "success" | "info" | "warn";

export type RuleMetric =
  | { type: "score"; factor: RuleFactor; weight: number }
  | { type: "min-level-gap"; gap: number }
  | { type: "same-department" }
  | { type: "max-assigns"; max: number }
  | { type: "min-shared-skills"; min: number };

export interface RuleItem {
  id: string;
  role: Role;
  position: number;
  enabled: boolean;
  metric: RuleMetric;
}

export interface DepartmentRules {
  mentor: RuleItem[];
  reviewer: RuleItem[];
}

export interface Department {
  id: string;
  name: string;
  color: string;
  leadId: string | null;
  rules: DepartmentRules;
  createdAt: string;
  updatedAt: string;
}

export interface Tribe {
  id: string;
  name: string;
  departmentId: string;
  leadId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Person {
  id: string;
  name: string;
  email: string | null;
  title: string | null;
  tribeId: string;
  level: Level;
  location: string;
  skills: string[];
  isMentor: boolean;
  isReviewer: boolean;
  mentorId: string | null;
  reviewerId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityItem {
  id: string;
  tone: ActivityTone;
  category: string;
  text: string;
  entityType: string | null;
  entityId: string | null;
  createdAt: string;
}

export interface ActivityListResponse {
  items: ActivityItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface Coverage {
  pct: number;
  covered: number;
  eligible: number;
}

export interface OrgSummary {
  totalPeople: number;
  totalDepartments: number;
  totalTribes: number;
  activeMentors: number;
  activeReviewers: number;
  mentorCoverage: Coverage;
  reviewerCoverage: Coverage;
  openAssignments: number;
  mentorGaps: number;
  reviewerGaps: number;
  avgMentorLoad: number;
}

export interface OrgSnapshot {
  departments: Department[];
  tribes: Tribe[];
  people: Person[];
  activity: ActivityItem[];
  summary: OrgSummary;
}

export interface ScoreParts {
  skill: number;
  location: number;
  level: number;
  capacity: number;
}

export interface ScoredCandidate {
  person: Person;
  score: number;
  parts: ScoreParts;
  reasons: string[];
  relaxed: string[];
  load: number;
  max: number;
}

export interface ProposalResponse {
  personId: string;
  role: Role;
  departmentId: string;
  departmentName: string;
  ruleSummary: string;
  relaxedAll: boolean;
  top: ScoredCandidate[];
  results: ScoredCandidate[];
  searchResults?: ScoredCandidate[] | null;
}

export interface AutoMatchItem {
  person: Person;
  role: Role;
  proposed: Person;
  score: number;
  reasons: string[];
  relaxed: string[];
  currentLoad: number;
  maxCapacity: number;
}

export interface AutoMatchPreviewResponse {
  items: AutoMatchItem[];
  unmatchedCount: number;
}

export interface AIStatusResponse {
  enabled: boolean;
  provider: string;
  model: string;
  baseUrl?: string | null;
  configured: boolean;
  reachable: boolean;
  modelReady: boolean;
  availableModels: string[];
  missingFields: string[];
  detail: string;
}

export interface SemanticInsight {
  candidateId: string;
  candidateName: string;
  adjacentSkills: string[];
  note: string;
}

export interface AIAdviceResponse {
  personId: string;
  role: Role;
  mode: "hybrid_adk" | "deterministic_fallback";
  provider: string;
  model: string;
  latencyMs: number;
  recommendedCandidateId: string | null;
  recommendedCandidateName: string | null;
  headline: string;
  rationale: string;
  semanticInsights: SemanticInsight[];
  tradeoffs: string[];
  ruleSummary: string;
  relaxedAll: boolean;
}

export interface CopilotMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ProposedAssignment {
  personId: string;
  personName: string;
  role: Role;
  targetId: string;
  targetName: string;
  currentHolderName: string | null;
  score: number;
  reason: string;
}

export interface AICopilotResponse {
  mode: "hybrid_adk" | "deterministic_fallback";
  provider: string;
  model: string;
  latencyMs: number;
  reply: string;
  toolsUsed: string[];
  proposedAssignments: ProposedAssignment[];
}

