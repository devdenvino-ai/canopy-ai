import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { AppShell } from "@/components/layout/AppShell";
import { OrganizationPage } from "@/pages/OrganizationPage";
import { MembersPage } from "@/pages/MembersPage";
import { RelationshipsPage } from "@/pages/RelationshipsPage";
import { MentorsPage } from "@/pages/MentorsPage";
import { RulesPage } from "@/pages/RulesPage";
import { ActivityPage } from "@/pages/ActivityPage";
import type { Role } from "@/lib/types";

const rootRoute = createRootRoute({
  component: AppShell,
});

const organizationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: OrganizationPage,
});

const membersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/members",
  validateSearch: (search: Record<string, unknown>): {
    view?: "table" | "graph";
    dept?: string;
    status?: "all" | "gaps" | "covered";
  } => ({
    view: search.view === "graph" ? "graph" : search.view === "table" ? "table" : undefined,
    dept: typeof search.dept === "string" && search.dept ? search.dept : undefined,
    status: search.status === "gaps" || search.status === "covered" || search.status === "all" ? search.status : undefined,
  }),
  component: MembersPage,
});

const relationshipsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/relationships",
  validateSearch: (search: Record<string, unknown>): {
    role?: Role;
    view?: "list" | "graph";
    dept?: string;
  } => ({
    role: search.role === "reviewer" ? "reviewer" : search.role === "mentor" ? "mentor" : undefined,
    view: search.view === "graph" ? "graph" : search.view === "list" ? "list" : undefined,
    dept: typeof search.dept === "string" && search.dept ? search.dept : undefined,
  }),
  component: RelationshipsPage,
});

const mentorsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mentors",
  validateSearch: (search: Record<string, unknown>): { role?: Role } => ({
    role: search.role === "reviewer" ? "reviewer" : search.role === "mentor" ? "mentor" : undefined,
  }),
  component: MentorsPage,
});

const rulesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/rules",
  validateSearch: (search: Record<string, unknown>): { dept?: string; role?: Role } => ({
    dept: typeof search.dept === "string" && search.dept ? search.dept : undefined,
    role: search.role === "reviewer" ? "reviewer" : search.role === "mentor" ? "mentor" : undefined,
  }),
  component: RulesPage,
});

const activityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/activity",
  component: ActivityPage,
});

export const routeTree = rootRoute.addChildren([
  organizationRoute,
  membersRoute,
  relationshipsRoute,
  mentorsRoute,
  rulesRoute,
  activityRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
