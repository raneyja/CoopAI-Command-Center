"use client";

import { useEffect, useRef, useState } from "react";
import type { Turn } from "@/lib/chat/serve";
import { postChat } from "@/lib/chat-client";
import { NEW_CHAT, noteSavedChat } from "@/lib/recent-chats";
import { AnswerCard } from "@/components/AnswerCard";
import { Composer } from "@/components/Composer";
import type { Dashboard } from "@/lib/types";

/** True once a link is followed, before the next page has replaced this one. */
let leaving = false;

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
  opening = "",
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
  opening?: string;
}) {
  const [turns, setTurns] = useState(initialTurns);
  const [chatId, setChatId] = useState(initialChatId);
  const [pending, setPending] = useState(opening);
  const [pendingImage, setPendingImage] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  // Bumped when this conversation is left, so a late answer cannot pull the person back.
  const visit = useRef(0);
  const mounted = useRef(true);
  const empty = turns.length === 0 && !pending && !pendingImage;

  useEffect(() => {
    const scroll = endRef.current?.closest(".talk-scroll");
    if (scroll instanceof HTMLElement) scroll.scrollTop = scroll.scrollHeight;
  }, [turns, pending, pendingImage]);

  async function send(question: string, image: string) {
    const mine = visit.current;
    leaving = false;
    onStarted?.();
    setSending(true);
    setPending(question);
    setPendingImage(image);
    setFailed("");
    try {
      const result = await postChat({ projectId, chatId, question, image, prior: chatId ? [] : turns });
      const home = projectId ? `/projects/${projectId}/assistant` : "/";
      if (result.ok && result.chatId) noteSavedChat(home, { id: result.chatId, title: turns.find((turn) => turn.question)?.question || question });
      if (mine !== visit.current || !mounted.current) return;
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
      // The answer is already on screen, so only the address changes.
      if (result.chatId && window.location.pathname === home && !leaving) window.history.replaceState(null, "", `${home}?chat=${result.chatId}`);
    } catch {
      if (mine !== visit.current || !mounted.current) return;
      setFailed("The answer did not come back.");
      setSending(false);
    }
  }

  useEffect(() => {
    const reset = () => {
      visit.current += 1;
      setTurns([]);
      setChatId("");
      setPending("");
      setPendingImage("");
      setSending(false);
      setFailed("");
    };
    const follow = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link && !event.metaKey && !event.ctrlKey && !event.shiftKey) leaving = true;
    };
    mounted.current = true;
    window.addEventListener(NEW_CHAT, reset);
    document.addEventListener("click", follow, true);
    return () => {
      mounted.current = false;
      window.removeEventListener(NEW_CHAT, reset);
      document.removeEventListener("click", follow, true);
    };
  }, []);

  useEffect(() => {
    if (!opening) return;
    const timer = setTimeout(() => void send(opening, ""), 0);
    return () => clearTimeout(timer);
    // Runs once for the question in the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opening]);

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
          {failed ? <p className="lead">{failed}</p> : (
              <p className="quiet-line" role="status" aria-live="polite">
                <span className="working-dot" aria-hidden="true" />
                Working on your answer…
              </p>
            )}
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
