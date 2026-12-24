import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { Toaster } from "sonner";
import {
  AuthStateProvider,
  NavProvider,
  OidcAuthProvider,
  getAppConfig,
  type AuthState,
} from "@devdenvino/rts-platform-sdk";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { UIStateProvider } from "@/lib/ui-state";
import { router } from "@/router";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const standaloneFallbackAuth: AuthState = {
  user: null,
  isAuthenticated: false,
  isLoading: false,
  signinRedirect: async () => undefined,
  signinSilent: async () => undefined,
  signoutRedirect: async () => undefined,
  removeUser: async () => undefined,
};

const appConfig = getAppConfig("canopy");

const appTree = (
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
);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider>
      {appConfig?.oidcConfig ? (
        <OidcAuthProvider settings={appConfig.oidcConfig}>
          {appTree}
        </OidcAuthProvider>
      ) : (
        <AuthStateProvider value={standaloneFallbackAuth}>
          {appTree}
        </AuthStateProvider>
      )}
    </ThemeProvider>
  </React.StrictMode>,
);
