"use client";

import { useEffect } from "react";
import { rememberStep } from "@/app/import-actions";

export function RememberStep({
  projectId,
  step,
}: {
  projectId: string;
  step: "upload" | "columns" | "values" | "review";
}) {
  useEffect(() => {
    void rememberStep(projectId, step);
  }, [projectId, step]);
  return null;
}
