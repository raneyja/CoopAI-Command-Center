"use client";

import Link from "next/link";
import React, { useState } from "react";
import { chatHref, railExpandLabel, visibleRailChats, type RailChat } from "@/lib/recent-chats";

export function RecentChats({ chats, base }: { chats: RailChat[]; base: string }) {
  const [expanded, setExpanded] = useState(false);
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
