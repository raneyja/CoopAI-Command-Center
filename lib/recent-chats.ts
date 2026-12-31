export const RECENT_CHAT_LIMIT = 10;

export type RailChat = { id: string; title: string };

export function visibleRailChats(chats: RailChat[], expanded: boolean) {
  if (expanded || chats.length <= RECENT_CHAT_LIMIT) return chats;
  return chats.slice(0, RECENT_CHAT_LIMIT);
}

export function railExpandLabel(count: number, expanded: boolean) {
  if (count <= RECENT_CHAT_LIMIT) return "";
  return expanded ? "Show less" : "Show more";
}

export function chatHref(base: string, chatId: string) {
  return `${base || "/"}?chat=${encodeURIComponent(chatId)}`;
}

/** Sent when New chat is chosen, so a chat opened on the same address starts clean. */
export const NEW_CHAT = "coopai:new-chat";

/** Sent when a chat is saved, so the list of chats shows it without reloading the page. */
export const CHAT_SAVED = "coopai:chat-saved";

const savedHere = new Map<string, RailChat[]>();

export function noteSavedChat(base: string, chat: RailChat) {
  const held = savedHere.get(base) ?? [];
  const title = held.find((item) => item.id === chat.id)?.title || chat.title.replace(/\s+/g, " ").trim();
  savedHere.set(base, [{ id: chat.id, title }, ...held.filter((item) => item.id !== chat.id)]);
  window.dispatchEvent(new Event(CHAT_SAVED));
}

/** Chats saved in this tab first, then the rest as the server listed them. */
export function withSavedChats(base: string, chats: RailChat[]): RailChat[] {
  const held = savedHere.get(base);
  if (!held) return chats;
  const listed = new Map(chats.map((chat) => [chat.id, chat]));
  const ids = new Set(held.map((chat) => chat.id));
  return [...held.map((chat) => listed.get(chat.id) ?? chat), ...chats.filter((chat) => !ids.has(chat.id))];
}
