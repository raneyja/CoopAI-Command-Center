"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { continueChat, type Turn } from "@/app/ask-actions";
import { AnswerCard } from "@/components/AnswerCard";
import { Composer } from "@/components/Composer";
import type { Dashboard } from "@/lib/types";

export function Conversation({
  projectId,
  placeholder,
  canSave,
  canAttach,
  attachProjects = [],
  dashboards,
  turns: initialTurns,
  chatId: initialChatId,
  base,
  greeting,
  fit = false,
  onStarted,
}: {
  projectId: string;
  placeholder: string;
  canSave: boolean;
  canAttach: boolean;
  attachProjects?: { id: string; name: string }[];
  dashboards: Dashboard[];
  turns: Turn[];
  chatId: string;
  base: string;
  greeting: string;
  fit?: boolean;
  onStarted?: () => void;
}) {
  const router = useRouter();
  const [turns, setTurns] = useState(initialTurns);
  const [chatId, setChatId] = useState(initialChatId);
  const [pending, setPending] = useState("");
  const [pendingImage, setPendingImage] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const empty = turns.length === 0 && !pending && !pendingImage;

  useEffect(() => {
    const scroll = endRef.current?.closest(".talk-scroll");
    if (scroll instanceof HTMLElement) scroll.scrollTop = scroll.scrollHeight;
  }, [turns, pending, pendingImage]);

  async function send(question: string, image: string) {
    onStarted?.();
    setSending(true);
    setPending(question);
    setPendingImage(image);
    setFailed("");
    try {
      const result = await continueChat({ projectId, chatId, question, image, prior: chatId ? [] : turns });
      if (!result.ok) {
        setFailed("The answer did not come back.");
        setSending(false);
        return;
      }
      setPending("");
      setPendingImage("");
      setSending(false);
      setTurns((current) => [...current, { question, answer: result.answer, image: result.image }]);
      setChatId(result.chatId);
      const path = projectId ? `/projects/${projectId}/assistant?chat=${result.chatId}` : `/?chat=${result.chatId}`;
      router.replace(path);
    } catch {
      setFailed("The answer did not come back.");
      setSending(false);
    }
  }

  const thread = (
    <>
      {turns.map((turn, index) => (
        <div className="turn" key={`${index}-${turn.question}`}>
          <AnswerCard answer={turn.answer} base={base} conversation image={turn.image} />
        </div>
      ))}
      {pending || pendingImage ? (
        <div className="thread convo">
          {pending ? <p className="bubble">{pending}</p> : null}
          {pendingImage ? <img className="chat-image" src={pendingImage} alt="Attached image" /> : null}
          {failed ? <p className="lead">{failed}</p> : <p className="quiet-line">Looking through the project…</p>}
        </div>
      ) : null}
      <div ref={endRef} />
    </>
  );
  const box = (
    <Composer
      fit={fit}
      projectId={projectId}
      placeholder={placeholder}
      canSave={canSave}
      canAttach={canAttach}
      attachProjects={attachProjects}
      question={turns.at(-1)?.question ?? ""}
      calls={(turns.at(-1)?.answer.calls ?? []).filter((call) => call.result?.ok === true).map(({ name, args }) => ({ name, args }))}
      dashboards={dashboards}
      sending={sending}
      onSend={send}
    />
  );

  if (fit && empty) {
    return (
      <div className="talk-fit talk-empty">
        <p className="talk-greeting">{greeting}</p>
        {box}
      </div>
    );
  }
  return (
    <div className={empty ? "talk talk-empty" : "talk"}>
      {empty ? (
        <div className="talk-empty-center">
          <p className="talk-greeting">{greeting}</p>
          {box}
        </div>
      ) : (
        <>
          <div className="talk-scroll">
            <div className="talk-column">{thread}</div>
          </div>
          {box}
        </>
      )}
    </div>
  );
}
