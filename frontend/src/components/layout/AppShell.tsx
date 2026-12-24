import { useState } from "react";
import { Outlet } from "@tanstack/react-router";
import { AlertCircle, RefreshCw } from "lucide-react";
import { useOrgSnapshot } from "@/lib/queries";
import { AppSidebar, SidebarContent } from "./AppSidebar";
import { CommandPalette } from "./CommandPalette";
import { Topbar } from "./Topbar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { AICopilotSheet } from "@/components/shared/AICopilotSheet";
import { AutoMatchDialog } from "@/components/shared/AutoMatchDialog";
import { OrgEntityDialogs } from "@/components/shared/OrgEntityDialogs";
import { PersonFormDialog } from "@/components/shared/PersonFormDialog";
import { PersonSheet } from "@/components/shared/PersonSheet";

export function AppShell() {
  const { data: snapshot, isLoading, isError, error, refetch } = useOrgSnapshot();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="flex h-screen bg-background">
        <div className="hidden w-[252px] border-r border-border bg-sidebar p-4 md:block">
          <Skeleton className="h-8 w-36" />
          <div className="mt-6 space-y-2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-6 space-y-5">
          <Skeleton className="h-12 w-full" />
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 w-full rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (isError || !snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="surface-card max-w-md rounded-xl border border-border bg-card p-6 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-destructive" />
          <h1 className="mt-3 font-display text-lg font-semibold">Unable to connect to Canopy API</h1>
          <p className="mt-1.5 text-[13px] text-muted-foreground">
            {error instanceof Error ? error.message : "Make sure the FastAPI server and PostgreSQL database are running."}
          </p>
          <Button className="mt-4" onClick={() => refetch()}>
            <RefreshCw className="h-3.5 w-3.5" /> Retry connection
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <AppSidebar snapshot={snapshot} />

      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent side="left" className="w-[264px] p-0">
          <SidebarContent snapshot={snapshot} onNavigate={() => setMobileMenuOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar snapshot={snapshot} onOpenMobileMenu={() => setMobileMenuOpen(true)} />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6">
            <Outlet />
          </div>
        </main>
      </div>

      <CommandPalette snapshot={snapshot} />
      <AICopilotSheet />
      <PersonSheet snapshot={snapshot} />
      <PersonFormDialog snapshot={snapshot} />
      <OrgEntityDialogs snapshot={snapshot} />
      <AutoMatchDialog snapshot={snapshot} />
    </div>
  );
}
