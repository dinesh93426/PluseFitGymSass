"use client";

import React, { useEffect, useState } from "react";
import { History, RotateCcw, Send, Sparkles } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { aiService } from "@/services/ai.service";
import { ApiClientError } from "@/api/client";
import type { AIChatMessage } from "@/types/gym";
import { toast } from "sonner";

const SUGGESTED_QUESTIONS = [
  "How much revenue did my gym generate this month?",
  "Which members are likely to cancel?",
  "How many memberships expire this week?",
  "Which membership plan generates the most revenue?",
  "Which days have the highest attendance?",
  "Which leads should my staff contact today?",
  "Why did revenue decrease this month?",
  "How can I improve member retention?",
  "Which trainers have the highest workload?",
];

export function AiCopilotChat() {
  const { activeGym, activeBranchId } = useTenantContext();
  const aiSettings = useGymStore((s) => s.aiSettings);

  const [messages, setMessages] = useState<AIChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);

  useEffect(() => {
    let cancelled = false;
    aiService
      .listConversations(1, 5)
      .then((res) => {
        const latest = res.items[0];
        if (!cancelled && latest?.id) {
          const id = String(latest.id);
          setConversationId(id);
          return aiService.getConversation(id).then((conv) => {
            if (cancelled || !Array.isArray(conv.messages)) return;
            const mapped: AIChatMessage[] = (conv.messages as Array<Record<string, unknown>>).map((m) => ({
              id: String(m.id),
              role: String(m.role).toUpperCase() === "USER" ? "user" : "assistant",
              content: String(m.content || ""),
              timestamp: m.createdAt
                ? new Date(String(m.createdAt)).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
                : "",
            }));
            setMessages(mapped);
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err instanceof ApiClientError ? err.message : "Could not load AI conversation history.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const clearAiChat = async () => {
    if (conversationId) {
      try {
        await aiService.deleteConversation(conversationId);
      } catch (err) {
        toast.error(err instanceof ApiClientError ? err.message : "Could not clear AI conversation history.");
        return;
      }
    }
    setConversationId(undefined);
    setMessages([]);
    toast.info("Cleared AI conversation history");
  };

  const dispatchQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || isTyping) return;
    const nowTime = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
    const userMsg: AIChatMessage = {
      id: `user-${crypto.randomUUID()}`,
      role: "user",
      content: q,
      timestamp: nowTime,
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsTyping(true);
    setInput("");

    try {
      const res = await aiService.chat({
        message: q,
        conversationId,
        branchId: activeBranchId === "all" ? undefined : activeBranchId,
      });
      setConversationId(res.conversationId);
      const rev = (res.supportingMetrics?.revenue as Record<string, unknown> | undefined) ?? {};
      const churn = (res.supportingMetrics?.churnSummary as Record<string, unknown> | undefined) ?? {};
      const assistantMsg: AIChatMessage = {
        id: res.assistantMessageId,
        role: "assistant",
        content: res.reply,
        timestamp: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
        metrics: [
          { label: "Month Revenue", value: `₹${Number(rev.currentMonthNetRevenueInr ?? 0).toLocaleString("en-IN")}` },
          { label: "High Churn Risk", value: String(churn.highRiskCount ?? 0) },
          { label: "Tokens Used", value: String(res.usage.totalTokens) },
        ],
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "AI assistant request failed. Verify AI provider configuration.";
      toast.error(msg);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${crypto.randomUUID()}`,
          role: "assistant",
          content: `Unable to generate AI response: ${msg}`,
          timestamp: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  const aiChat = messages;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Chat Interface */}
        <Card className="flex flex-col lg:col-span-8 h-[640px]">
          <CardHeader className="border-b border-[#E4EAE5] py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#075B55] text-white">
                  <Sparkles className="h-4 w-4 text-[#A8D5C8]" />
                </div>
                <div>
                  <CardTitle className="text-sm font-semibold">PulseFit Business Copilot</CardTitle>
                  <CardDescription>
                    Grounded in {activeGym?.name} authorized backend data and processed by the configured AI provider
                    {" "}· Tone: {aiSettings.assistantTone}
                  </CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="default">Live Backend AI</Badge>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void clearAiChat()}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear Chat
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="flex-1 overflow-y-auto p-4 space-y-4">
            {aiChat.map((msg) => (
              <div key={msg.id} className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-[#075B55] text-white"
                      : "border border-[#E4EAE5] bg-[#EEF2EA]/70 text-[#202C2B]"
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.content}</p>
                  {msg.metrics && msg.metrics.length > 0 && (
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {msg.metrics.map((m) => (
                        <div key={m.label} className="rounded-lg border border-[#E4EAE5] bg-white p-2.5">
                          <p className="text-[10px] text-[#84918D]">{m.label}</p>
                          <p className="mt-0.5 text-sm font-bold text-[#075B55] tabular-nums">{m.value}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <span className="mt-1 text-[10px] text-[#A3ADA8]">{msg.timestamp}</span>
              </div>
            ))}

            {!aiChat.length && !isTyping && (
              <p className="py-8 text-center text-sm text-[#84918D]">
                Ask a question to get started. Replies are generated from your authorized gym data.
              </p>
            )}

            {isTyping && (
              <div className="flex items-start">
                <div className="rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] px-4 py-2.5 text-xs text-[#84918D]">
                  Analyzing gym records...
                </div>
              </div>
            )}
          </CardContent>

          <div className="border-t border-[#E4EAE5] p-3 space-y-2.5 bg-white rounded-b-xl">
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => dispatchQuestion(q)}
                  className="rounded-full border border-[#E4EAE5] bg-[#EEF2EA] px-2.5 py-1 text-[11px] font-medium text-[#202C2B] hover:border-[#075B55] hover:text-[#075B55] cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                dispatchQuestion(input);
              }}
              className="flex gap-2"
            >
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about revenue, cancellations, renewals, attendance, leads, or trainers..."
              />
              <Button type="submit" disabled={isTyping}>
                <Send className="h-4 w-4" />
                Ask
              </Button>
            </form>
          </div>
        </Card>

        {/* AI availability */}
        <div className="lg:col-span-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="h-4 w-4 text-[#075B55]" />
                AI assistant
              </CardTitle>
              <CardDescription>Answers use the secured backend AI integration.</CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-[#84918D]">
              AI provider availability and subscription entitlements are verified by the backend. No sample reports are shown.
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <History className="h-4 w-4 text-[#84918D]" />
                Backend Integration Architecture
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-[#84918D] space-y-1.5">
              <p>AI requests are sent through the authenticated FitBoat API. Provider credentials remain server-side.</p>
              <p>Responses are unavailable until an AI provider is configured and the organization is entitled to use the assistant.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
