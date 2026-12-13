"use client";

import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportFrontendError } from "@/lib/monitoring";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "An unexpected UI error occurred.",
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    void reportFrontendError({
      message: error.message || "React render error",
      code: "REACT_ERROR_BOUNDARY",
      component: info.componentStack?.split("\n")[1]?.trim() ?? "ErrorBoundary",
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-[#E4EAE5] bg-white p-8 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-semibold text-[#202C2B]">Something went wrong</h2>
          <p className="mt-1 max-w-md text-sm text-[#84918D]">
            {this.state.message}
          </p>
          <Button
            className="mt-4 bg-[#075B55] text-white hover:bg-[#064A45]"
            onClick={() => {
              this.setState({ hasError: false, message: "" });
              window.location.reload();
            }}
          >
            <RotateCcw className="mr-2 h-4 w-4" />
            Reload Page
          </Button>
        </div>
      );
    }

    return this.props.children;
  }
}
