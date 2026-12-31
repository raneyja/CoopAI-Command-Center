"use client";

import { useEffect, useState } from "react";
import { AnswerCard } from "@/components/AnswerCard";
import type { Answer } from "@/lib/answer-types";
import { postChat } from "@/lib/chat-client";

/** Fills in a chart that still needs the model after the dashboard is on screen. */
export function LaterChart({ projectId, dashboardId, chartId, base }: { projectId: string; dashboardId: string; chartId: string; base: string }) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let open = true;
    postChat({ projectId, dashboardId, chartId })
      .then((reply) => {
        if (!open) return;
        if (reply.ok) setAnswer(reply.answer);
        else setFailed(true);
      })
      .catch(() => open && setFailed(true));
    return () => {
      open = false;
    };
  }, [projectId, dashboardId, chartId]);
  if (answer) return <AnswerCard answer={answer} base={base} bare />;
  if (failed) return <p className="quiet-line">This chart didn't come back.</p>;
  return (
    <p className="quiet-line" role="status">
      <span className="working-dot" aria-hidden="true" />
      Refreshing this chart…
    </p>
  );
}
