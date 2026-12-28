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
