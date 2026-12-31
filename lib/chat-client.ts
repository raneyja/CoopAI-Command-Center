import type { ChatReply } from "./chat/serve";

export async function postChat(body: Record<string, unknown>): Promise<ChatReply> {
  const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return (await response.json()) as ChatReply;
}
