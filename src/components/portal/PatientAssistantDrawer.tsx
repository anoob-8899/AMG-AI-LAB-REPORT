"use client";

import React, { useState } from "react";
import { Loader2, MessageSquare, Send, Sparkles, X } from "lucide-react";
import { LabReport } from "@/types/lab";

interface PatientAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  report: LabReport;
}

interface ChatMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
}

export function PatientAssistantDrawer({
  open,
  onClose,
  report,
}: PatientAssistantDrawerProps) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: `Hello ${report.patientName.split(" ")[0]}. I can help explain the markers in your reviewed ${report.reportTitle}. I do not diagnose or prescribe — please consult your doctor for medical decisions.`,
    },
  ]);

  if (!open) return null;

  const firstTestName = report.tests[0]?.testName || "this test";
  const suggestions = [
    `What is ${firstTestName}?`,
    "Which results should I discuss with my doctor?",
    "Why is a result outside the reference range?",
  ];

  const sendQuestion = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/portal/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed, report }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text:
            data.answer ||
            "I could not answer that question from your approved report data.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text: "Unable to reach the assistant right now. Please try again.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#123C40]/35 sm:items-center sm:p-4">
      <div className="flex h-[82vh] w-full max-w-[430px] flex-col rounded-t-[16px] border border-[#DCE3E0] bg-[#F0F2F1] shadow-lg sm:h-[580px] sm:rounded-[14px]">
        {/* Header */}
        <div className="flex items-center justify-between rounded-t-[16px] bg-[#123C40] px-4 py-3 text-white sm:rounded-t-[14px]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#A8D5D0]" strokeWidth={1.75} />
            <div>
              <div className="text-[13.5px] font-semibold">Report Assistant</div>
              <div className="text-[10.5px] text-[#A8D5D0]">
                Bounded to your reviewed {report.reportCode}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-[#A8D5D0] hover:bg-white/10"
            aria-label="Close assistant"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5 text-[12.5px]">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] whitespace-pre-line rounded-[12px] px-3 py-2 leading-relaxed ${
                  m.role === "user"
                    ? "bg-[#123C40] text-white"
                    : "border border-[#E2E7E5] bg-[#F8F9F8] text-[#202928]"
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-1.5 text-[11.5px] text-[#64736F]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#388E83]" />
              Reviewing your approved report...
            </div>
          )}
        </div>

        {/* Quick prompts */}
        <div className="flex gap-1.5 overflow-x-auto border-t border-[#E2E7E5] bg-[#F8F9F8] px-3 py-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => sendQuestion(s)}
              className="shrink-0 rounded-full bg-[#E5EEEB] px-2.5 py-1 text-[11px] font-medium text-[#123C40] hover:bg-[#D9E7E3]"
            >
              {s}
            </button>
          ))}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="flex items-center gap-2 border-t border-[#E2E7E5] bg-white p-2.5 safe-bottom"
        >
          <MessageSquare className="ml-1 h-4 w-4 shrink-0 text-[#869490]" />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about a test in this report..."
            className="flex-1 bg-transparent text-[12.5px] text-[#202928] placeholder-[#869490] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="rounded-[8px] bg-[#123C40] p-2 text-white hover:bg-[#0E2F33] disabled:opacity-40"
            aria-label="Send question"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
