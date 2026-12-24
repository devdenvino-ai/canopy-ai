import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { Toaster } from "sonner";
import {
  CONTRACT_VERSION,
  HostAuthProvider,
  NavProvider,
  type Mount,
  type MountContext,
  type NavData,
  type Unmount,
} from "@devdenvino/rts-platform-sdk";
import {
  GraduationCap,
  History,
  Network,
  Share2,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { setApiAuth } from "@/lib/api";
import { UIStateProvider } from "@/lib/ui-state";
import { routeTree } from "@/router";
import "./index.css";

export { CONTRACT_VERSION };

function buildNavData(basePath: string): NavData {
  return {
    basePath,
    menuItems: [
      { title: "Organization", href: "/", icon: Network },
      { title: "Members", href: "/members", icon: Users },
      { title: "Relationships", href: "/relationships", icon: Share2 },
      { title: "Mentors & Reviewers", href: "/mentors", icon: GraduationCap },
      { title: "Proposal Rules", href: "/rules", icon: SlidersHorizontal },
      { title: "Activity Log", href: "/activity", icon: History },
    ],
  };
}

/**
 * Module Federation mount entrypoint following @devdenvino/rts-platform-sdk contract v2.
 */
export const mount: Mount = (element: HTMLElement, context: MountContext): Unmount => {
  setApiAuth({
    getToken: () => context.auth.getUser()?.access_token,
    refresh: async () => (await context.auth.signinSilent())?.access_token,
  });

  context.setNav({
    navItems: buildNavData(context.basepath),
    endNavItems: { menuItems: [] },
  });

  const router = createRouter({
    routeTree,
    history: context.history,
    basepath: context.basepath,
    defaultPreload: "intent",
  });

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  });

  const root = ReactDOM.createRoot(element);
  root.render(
    <React.StrictMode>
      <ThemeProvider>
        <HostAuthProvider auth={context.auth}>
          <NavProvider>
            <QueryClientProvider client={queryClient}>
              <TooltipProvider delayDuration={180}>
                <UIStateProvider>
                  <RouterProvider router={router} />
                  <Toaster position="bottom-right" richColors closeButton />
                </UIStateProvider>
              </TooltipProvider>
            </QueryClientProvider>
          </NavProvider>
        </HostAuthProvider>
      </ThemeProvider>
    </React.StrictMode>,
  );

  return () => {
    root.unmount();
    queryClient.clear();
  };
};
