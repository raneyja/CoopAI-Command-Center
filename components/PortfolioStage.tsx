"use client";

import { useEffect, useState, type ReactNode } from "react";
import { NEW_CHAT } from "@/lib/recent-chats";
import { Conversation } from "@/components/Conversation";
import type { Turn } from "@/lib/chat/serve";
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
  opening,
  chatId,
  base,
  greeting,
}: {
  started: boolean;
  before: ReactNode;
  after: ReactNode;
  projectId: string;
  placeholder: string;
  canSave: boolean;
  canAttach: boolean;
  attachProjects: { id: string; name: string }[];
  dashboards: Dashboard[];
  turns: Turn[];
  opening?: string;
  chatId: string;
  base: string;
  greeting: string;
}) {
  const [immersed, setImmersed] = useState(started);
  useEffect(() => {
    const leave = () => setImmersed(false);
    window.addEventListener(NEW_CHAT, leave);
    return () => window.removeEventListener(NEW_CHAT, leave);
  }, []);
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
          opening={opening}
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
