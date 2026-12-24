import { useEffect, useRef, useState } from "react";
import { ArrowRight, Bot, CheckCircle2, Send, Sparkles, Wrench } from "lucide-react";
import type { AICopilotResponse, CopilotMessage, ProposedAssignment } from "@/lib/types";
import { useAICopilot, useAIStatus, useApplyAutoMatch } from "@/lib/queries";
import { useUIState } from "@/lib/ui-state";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";

const QUICK_PROMPTS = [
  "Which departments have the most open mentor gaps?",
  "Rebalance Customer Success so Nadia Karim drops under capacity",
  "Suggest the best mentor for Lucas Silva and explain adjacent skills",
  "Who are the strongest unactivated mentor candidates in Engineering?",
];

interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: Omit<AICopilotResponse, "reply">;
}

function renderFormattedText(text: string) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        const isBullet = trimmed.startsWith("- ") || trimmed.startsWith("* ");
        const content = isBullet ? trimmed.slice(2) : trimmed;
        const segments = content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        const rendered = segments.map((seg, j) => {
          if (seg.startsWith("**") && seg.endsWith("**")) {
            return (
              <strong key={j} className="font-semibold text-foreground">
                {seg.slice(2, -2)}
              </strong>
            );
          }
          if (seg.startsWith("`") && seg.endsWith("`")) {
            return (
              <code key={j} className="rounded bg-secondary px-1 py-0.5 font-mono text-[11.5px]">
                {seg.slice(1, -1)}
              </code>
            );
          }
          return <span key={j}>{seg}</span>;
        });
        if (isBullet) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" />
              <span className="min-w-0 flex-1">{rendered}</span>
            </div>
          );
        }
        return <p key={i}>{rendered}</p>;
      })}
    </div>
  );
}

function PlanApprovalBlock({ proposals }: { proposals: ProposedAssignment[] }) {
  const applyMutation = useApplyAutoMatch();
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(proposals.map((p) => `${p.personId}:${p.role}`)),
  );
  const [applied, setApplied] = useState(false);

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleApply = () => {
    const batch = proposals
      .filter((p) => selected.has(`${p.personId}:${p.role}`))
      .map((p) => ({ personId: p.personId, role: p.role, targetId: p.targetId }));
    if (batch.length === 0) return;
    applyMutation.mutate(batch, { onSuccess: () => setApplied(true) });
  };

  return (
    <div className="mt-3 space-y-2 rounded-lg border border-primary/25 bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
          Proposed Assignments ({proposals.length})
        </span>
        {applied && (
          <Badge variant="default">
            <CheckCircle2 className="h-3 w-3" /> Applied
          </Badge>
        )}
      </div>

      <div className="space-y-1.5">
        {proposals.map((item) => {
          const key = `${item.personId}:${item.role}`;
          const checked = selected.has(key);
          return (
            <div
              key={key}
              onClick={() => !applied && toggle(key)}
              className={cn(
                "flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 transition-colors",
                checked ? "border-primary/40 bg-primary-soft/35" : "border-border bg-background hover:bg-secondary/40",
                applied && "cursor-default opacity-80",
              )}
            >
              <Checkbox
                checked={checked}
                disabled={applied}
                onCheckedChange={() => toggle(key)}
                onClick={(e) => e.stopPropagation()}
                className="mt-0.5"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
                  <span className="font-semibold text-foreground">{item.personName}</span>
                  <ArrowRight className="h-3 w-3 text-muted-foreground" />
                  <span className="font-medium text-foreground">{item.targetName}</span>
                  <Badge variant={item.role === "mentor" ? "default" : "warning"} className="capitalize">
                    {item.role}
                  </Badge>
                  <span className="ml-auto font-mono text-[11px] font-semibold tabular-nums text-primary">
                    score {item.score}
                  </span>
                </div>
                <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                  {item.currentHolderName ? `Replaces ${item.currentHolderName} · ` : ""}
                  {item.reason}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {!applied && (
        <div className="flex justify-end pt-1">
          <Button size="xs" disabled={selected.size === 0 || applyMutation.isPending} onClick={handleApply}>
            {applyMutation.isPending ? "Applying…" : `Apply Selected (${selected.size})`}
          </Button>
        </div>
      )}
    </div>
  );
}

export function AICopilotSheet() {
  const { copilotOpen, closeCopilot, copilotInitialPrompt, clearCopilotInitialPrompt } = useUIState();
  const statusQuery = useAIStatus(copilotOpen);
  const copilotMutation = useAICopilot();
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const sendMessage = (raw: string) => {
    const text = raw.trim();
    if (!text || copilotMutation.isPending) return;
    const history: CopilotMessage[] = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    const userMsg: ChatEntry = { id: `u-${Date.now()}`, role: "user", content: text };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");

    copilotMutation.mutate(
      { message: text, history },
      {
        onSuccess: (res) => {
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: "assistant",
              content: res.reply,
              meta: {
                mode: res.mode,
                provider: res.provider,
                model: res.model,
                latencyMs: res.latencyMs,
                toolsUsed: res.toolsUsed,
                proposedAssignments: res.proposedAssignments,
              },
            },
          ]);
        },
      },
    );
  };

  useEffect(() => {
    if (copilotOpen && copilotInitialPrompt) {
      const prompt = copilotInitialPrompt;
      clearCopilotInitialPrompt();
      sendMessage(prompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copilotOpen, copilotInitialPrompt]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, copilotMutation.isPending]);

  const status = statusQuery.data;
  const ready = Boolean(status?.enabled && status?.reachable && status?.modelReady);

  return (
    <Sheet open={copilotOpen} onOpenChange={(o) => !o && closeCopilot()}>
      <SheetContent className="flex h-full max-w-xl flex-col gap-0 p-0">
        <SheetHeader className="shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <SheetTitle>Canopy AI Copilot</SheetTitle>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    statusQuery.isError ? "bg-destructive" : ready ? "bg-primary" : "bg-warning",
                  )}
                />
                <span>
                  {status
                    ? `${status.provider} · ${status.model}`
                    : statusQuery.isError
                      ? "Provider status unavailable"
                      : "Checking provider…"}
                </span>
                <span className="text-border">·</span>
                <span>Google ADK Hybrid</span>
              </div>
            </div>
          </div>
          {statusQuery.isError && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-destructive/25 bg-destructive/10 px-2.5 py-1.5 text-[11.5px] text-destructive">
              <span className="min-w-0 flex-1 truncate">
                {statusQuery.error instanceof Error
                  ? statusQuery.error.message
                  : "Could not reach AI status endpoint"}
              </span>
              <Button size="xs" variant="outline" onClick={() => statusQuery.refetch()}>
                Retry
              </Button>
            </div>
          )}
          {!statusQuery.isError && status && !ready && (
            <p className="mt-2 rounded-md border border-warning/25 bg-warning-soft/60 px-2.5 py-1.5 text-[11.5px] text-warning">
              {status.detail}
            </p>
          )}
        </SheetHeader>

        {/* Conversation feed */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {messages.length === 0 ? (
            <div className="space-y-4 pt-2">
              <div className="rounded-xl border border-border bg-secondary/40 p-4">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
                  <Bot className="h-4 w-4 text-primary" />
                  Grounded in live PostgreSQL &amp; policy rules
                </div>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                  Ask about coverage gaps, adjacent skill matches, overloaded Staff mentors, or multi-step rebalancing.
                  Changes are never applied without your approval.
                </p>
              </div>
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Try asking
                </p>
                <div className="grid gap-1.5">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      className="cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-left text-[12.5px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-primary-soft/30"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className={cn("flex flex-col", msg.role === "user" ? "items-end" : "items-start")}>
                <div
                  className={cn(
                    "max-w-[92%] rounded-xl px-3.5 py-2.5",
                    msg.role === "user"
                      ? "bg-primary text-primary-foreground text-[13px]"
                      : "w-full border border-border bg-card text-foreground",
                  )}
                >
                  {msg.role === "user" ? msg.content : renderFormattedText(msg.content)}

                  {msg.meta && (
                    <div className="mt-2.5 space-y-2 border-t border-border/70 pt-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-muted-foreground">
                        <Badge variant={msg.meta.mode === "hybrid_adk" ? "default" : "warning"}>
                          {msg.meta.mode === "hybrid_adk" ? "ADK Hybrid" : "Deterministic Fallback"}
                        </Badge>
                        <span className="font-mono tabular-nums">{msg.meta.latencyMs}ms</span>
                        {msg.meta.toolsUsed.length > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Wrench className="h-3 w-3" />
                            {msg.meta.toolsUsed.join(", ")}
                          </span>
                        )}
                      </div>

                      {msg.meta.proposedAssignments.length > 0 && (
                        <PlanApprovalBlock proposals={msg.meta.proposedAssignments} />
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {copilotMutation.isPending && (
            <div className="space-y-2 rounded-xl border border-border bg-card p-3.5">
              <div className="flex items-center gap-2 text-[12px] font-medium text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 animate-pulse text-primary" />
                Inspecting organization data &amp; reasoning with {status?.model ?? "ADK"}…
              </div>
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="flex shrink-0 items-center gap-2 border-t border-border bg-card p-4"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about gaps, swaps, or mentorship policy…"
            disabled={copilotMutation.isPending}
          />
          <Button type="submit" size="icon" disabled={!input.trim() || copilotMutation.isPending} aria-label="Send message">
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
