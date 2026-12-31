"use client";

import Link from "next/link";
import React, { useEffect, useState } from "react";
import { CHAT_SAVED, chatHref, railExpandLabel, visibleRailChats, withSavedChats, type RailChat } from "@/lib/recent-chats";

export function RecentChats({ chats: listed, base }: { chats: RailChat[]; base: string }) {
  const [expanded, setExpanded] = useState(false);
  const [live, setLive] = useState(0);
  useEffect(() => {
    const update = () => setLive((n) => n + 1);
    update();
    window.addEventListener(CHAT_SAVED, update);
    return () => window.removeEventListener(CHAT_SAVED, update);
  }, []);
  const chats = live ? withSavedChats(base, listed) : listed;
  const shown = visibleRailChats(chats, expanded);
  const more = railExpandLabel(chats.length, expanded);
  return (
    <>
      <div className="nav-label">Recent chats</div>
      {chats.length === 0 ? (
        <p className="question">No chats yet.</p>
      ) : (
        <>
          {shown.map((chat) => (
            <Link
              className="question"
              key={chat.id}
              href={chatHref(base, chat.id)}
              title={chat.title}
              onClick={() => {
                const box = document.getElementById("nav-toggle") as HTMLInputElement | null;
                if (box) box.checked = false;
              }}
            >
              {chat.title || "Chat"}
            </Link>
          ))}
          {more ? (
            <button className="question" type="button" onClick={() => setExpanded((open) => !open)}>
              {more}
            </button>
          ) : null}
        </>
      )}
    </>
  );
}
