"use client";

import { useEffect, useRef, useState } from "react";
import { continueChat, type Turn } from "@/app/ask-actions";
import { AnswerCard } from "@/components/AnswerCard";
import { Composer } from "@/components/Composer";
import type { Dashboard } from "@/lib/types";

export function Conversation({
  projectId,
  placeholder,
  clearHref,
  canSave,
  dashboards,
  turns: initialTurns,
  chatId: initialChatId,
  base,
  fit = false,
  sourcesLine = "",
}: {
  projectId: string;
  placeholder: string;
  clearHref: string;
  canSave: boolean;
  dashboards: Dashboard[];
  turns: Turn[];
  chatId: string;
  base: string;
  fit?: boolean;
  sourcesLine?: string;
}) {
  const [turns, setTurns] = useState(initialTurns);
  const [chatId, setChatId] = useState(initialChatId);
  const [pending, setPending] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [turns, pending]);

  async function send(question: string) {
    setSending(true);
    setPending(question);
    setFailed("");
    try {
      const result = await continueChat({ projectId, chatId, question, prior: chatId ? [] : turns });
      if (!result.ok) {
        setFailed("The answer did not come back.");
        setSending(false);
        return;
      }
      setPending("");
      setSending(false);
      setTurns((current) => [...current, { question, answer: result.answer }]);
      setChatId(result.chatId);
      const path = projectId ? `/projects/${projectId}/assistant?chat=${result.chatId}` : `/?chat=${result.chatId}`;
      window.history.replaceState(null, "", path);
    } catch {
      setFailed("The answer did not come back.");
      setSending(false);
    }
  }

  const thread = (
    <>
      {turns.map((turn, index) => (
        <div className="turn" key={`${index}-${turn.question}`}>
          <AnswerCard answer={turn.answer} base={base} conversation />
        </div>
      ))}
      {pending ? (
        <div className="thread convo">
          <p className="bubble">{pending}</p>
          {failed ? <p className="lead">{failed}</p> : <p className="quiet-line">Looking through the project…</p>}
        </div>
      ) : null}
      {turns.length === 0 && !pending && sourcesLine ? <p className="quiet-line">{sourcesLine}</p> : null}
      <div ref={endRef} />
    </>
  );
  const box = (
    <Composer
      fit={fit}
      projectId={projectId}
      placeholder={placeholder}
      clearHref={clearHref}
      canSave={canSave}
      question={turns.at(-1)?.question ?? ""}
      dashboards={dashboards}
      sending={sending}
      onSend={send}
    />
  );

  if (fit) {
    return (
      <div className="talk-fit">
        {thread}
        {box}
      </div>
    );
  }
  return (
    <div className="talk">
      <div className="talk-scroll">
        <div className="talk-column">{thread}</div>
      </div>
      {box}
    </div>
  );
}
