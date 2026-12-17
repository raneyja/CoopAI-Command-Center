"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { SaveChart } from "@/components/SaveChart";
import type { Dashboard } from "@/lib/types";

export function Composer({
  projectId,
  placeholder,
  clearHref,
  canSave,
  question,
  dashboards,
  fit = false,
  sending = false,
  onSend,
}: {
  projectId: string;
  placeholder: string;
  clearHref: string;
  canSave: boolean;
  question: string;
  dashboards: Dashboard[];
  fit?: boolean;
  sending?: boolean;
  onSend: (question: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    const scroll = document.querySelector(".talk-scroll");
    if (scroll instanceof HTMLElement) scroll.scrollTop = scroll.scrollHeight;
  }, [open]);

  function grow(area: HTMLTextAreaElement) {
    area.style.height = "auto";
    const line = 16 * 1.5;
    area.style.height = `${Math.min(area.scrollHeight, line * 6)}px`;
  }

  function submit() {
    const value = text.replace(/\r\n/g, "\n").trim();
    if (!value || sending) return;
    setText("");
    if (areaRef.current) areaRef.current.style.height = "auto";
    void onSend(value);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  return (
    <div className={fit ? "composer-fit" : "talk-dock"}>
      <div className={fit ? undefined : "talk-column"}>
        {open && canSave ? <SaveChart projectId={projectId} question={question} dashboards={dashboards} /> : null}
        <form className="composer" onSubmit={onSubmit}>
          <textarea
            ref={areaRef}
            name="question"
            rows={1}
            maxLength={240}
            placeholder={placeholder}
            aria-label="Question"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              grow(event.target);
            }}
            onKeyDown={onKeyDown}
          />
          <div className="composer-controls">
            <div className="composer-left">
              <a className="icon-hit" href={clearHref} aria-label="New question">
                <PlusIcon />
              </a>
              {canSave ? (
                <button className="dash-slot" type="button" aria-label="Save on a dashboard" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
                  <ChartIcon />
                  <span className="composer-word">Dashboard</span>
                </button>
              ) : null}
            </div>
            <button className="ask-send" type="submit" aria-label="Ask" disabled={sending || text.trim().length === 0}>
              <ArrowIcon />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PlusIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 4.5v11M4.5 10h11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M3 14.5V9M8 14.5V4.5M13 14.5V7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 12.5V3.5M4.5 7 8 3.5 11.5 7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
