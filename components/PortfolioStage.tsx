"use client";

import { useState, type ReactNode } from "react";
import { Conversation } from "@/components/Conversation";
import type { Turn } from "@/app/ask-actions";
import type { Dashboard } from "@/lib/types";

export function PortfolioStage({
  started,
  before,
  after,
  projectId,
  placeholder,
  canSave,
  canAttach,
  attachProjects,
  dashboards,
  turns,
  chatId,
  base,
  greeting,
}: {
  started: boolean;
  before: ReactNode;
  after: ReactNode;
  recent: ReactNode;
  projectId: string;
  placeholder: string;
  canSave: boolean;
  canAttach: boolean;
  attachProjects: { id: string; name: string }[];
  dashboards: Dashboard[];
  turns: Turn[];
  chatId: string;
  base: string;
  greeting: string;
}) {
  const [immersed, setImmersed] = useState(started);
  return (
    <div className={immersed ? "talk-stage" : "talk talk-empty portfolio-landing"}>
      {immersed ? null : before}
      <section className={immersed ? "talk-stage-chat" : "portfolio-ask"}>
        <Conversation
          fit={!immersed}
          projectId={projectId}
          placeholder={placeholder}
          canSave={canSave}
          canAttach={canAttach}
          attachProjects={attachProjects}
          dashboards={dashboards}
          turns={turns}
          chatId={chatId}
          base={base}
          greeting={greeting}
          onStarted={() => setImmersed(true)}
        />
      </section>
      {immersed ? null : (
        <section className="portfolio-projects">
          {after}
        </section>
      )}
    </div>
  );
}
