"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";

export interface ConfirmDialogOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "default" | "danger";
}

export interface PromptDialogOptions {
  title?: string;
  message: string;
  placeholder?: string;
  defaultValue?: string;
  confirmText?: string;
  cancelText?: string;
  inputType?: "text" | "password";
  minLength?: number;
}

type DialogRequest =
  | {
      kind: "confirm";
      options: ConfirmDialogOptions;
      resolve: (value: boolean) => void;
    }
  | {
      kind: "prompt";
      options: PromptDialogOptions;
      resolve: (value: string | null) => void;
    };

interface InAppDialogContextValue {
  confirm: (options: ConfirmDialogOptions) => Promise<boolean>;
  prompt: (options: PromptDialogOptions) => Promise<string | null>;
}

const InAppDialogContext = createContext<InAppDialogContextValue | null>(null);

export function useInAppDialog(): InAppDialogContextValue {
  const ctx = useContext(InAppDialogContext);
  if (!ctx) {
    throw new Error("useInAppDialog must be used inside InAppDialogProvider");
  }
  return ctx;
}

export function InAppDialogProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState<DialogRequest | null>(null);
  const [inputValue, setInputValue] = useState("");
  const [validationError, setValidationError] = useState("");
  const activeRef = useRef<DialogRequest | null>(null);
  activeRef.current = active;

  const confirm = useCallback((options: ConfirmDialogOptions) => {
    return new Promise<boolean>((resolve) => {
      setValidationError("");
      setActive({ kind: "confirm", options, resolve });
    });
  }, []);

  const prompt = useCallback((options: PromptDialogOptions) => {
    return new Promise<string | null>((resolve) => {
      setInputValue(options.defaultValue ?? "");
      setValidationError("");
      setActive({ kind: "prompt", options, resolve });
    });
  }, []);

  const handleCancel = useCallback(() => {
    const req = activeRef.current;
    if (!req) return;
    setActive(null);
    if (req.kind === "confirm") {
      req.resolve(false);
    } else {
      req.resolve(null);
    }
  }, []);

  const handleSubmit = useCallback(
    (event?: React.FormEvent) => {
      if (event) event.preventDefault();
      const req = activeRef.current;
      if (!req) return;
      if (req.kind === "confirm") {
        setActive(null);
        req.resolve(true);
        return;
      }
      const trimmed = inputValue.trim();
      const minLen = req.options.minLength ?? 0;
      if (minLen > 0 && trimmed.length < minLen) {
        setValidationError(`Please enter at least ${minLen} characters.`);
        return;
      }
      setActive(null);
      req.resolve(trimmed);
    },
    [inputValue]
  );

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, handleCancel]);

  const isDanger = active?.kind === "confirm" && active.options.variant === "danger";

  return (
    <InAppDialogContext.Provider value={{ confirm, prompt }}>
      {children}
      {active && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#042A27]/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={handleCancel}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-[#E4EAE5] bg-white shadow-[0_24px_60px_rgba(7,91,85,0.18)]"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E4EAE5] px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    isDanger ? "bg-rose-50 text-rose-600" : "bg-[#E8F3EF] text-[#075B55]"
                  }`}
                >
                  {isDanger ? <AlertTriangle className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
                </div>
                <h3 className="text-base font-bold text-[#202C2B]">
                  {active.options.title ?? (active.kind === "confirm" ? "Confirm Action" : "Input Required")}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-[#84918D] hover:bg-[#F4F5E9] hover:text-[#202C2B]"
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 px-5 py-4">
              <p className="text-sm leading-relaxed text-[#52615D] whitespace-pre-line">
                {active.options.message}
              </p>

              {active.kind === "prompt" && (
                <div className="space-y-1.5">
                  <input
                    autoFocus
                    type={active.options.inputType ?? "text"}
                    value={inputValue}
                    onChange={(e) => {
                      setInputValue(e.target.value);
                      if (validationError) setValidationError("");
                    }}
                    placeholder={active.options.placeholder ?? "Enter value…"}
                    className="min-h-11 w-full rounded-xl border border-[#E4EAE5] bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#202C2B] outline-none focus:border-[#075B55] focus:ring-4 focus:ring-[#E8F3EF]"
                  />
                  {validationError && (
                    <p className="text-xs font-medium text-rose-600">{validationError}</p>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-[#E4EAE5] bg-[#F8FAF7] px-5 py-3.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[#E4EAE5] bg-white px-4 py-2 text-xs font-semibold text-[#202C2B] transition hover:bg-[#F4F5E9]"
              >
                {active.options.cancelText ?? "Cancel"}
              </button>
              <button
                type="submit"
                className={`inline-flex min-h-10 items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm transition ${
                  isDanger
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-[#075B55] hover:bg-[#064943]"
                }`}
              >
                {active.options.confirmText ?? "Confirm"}
              </button>
            </div>
          </form>
        </div>
      )}
    </InAppDialogContext.Provider>
  );
}
