export const GREETINGS = [
  "What's on the agenda today?",
  "How can I help?",
  "What are you working on?",
  "What's on your mind?",
  "Where should we start?",
  "What can I help with?",
];

export function openingGreeting() {
  return GREETINGS[Math.floor(Math.random() * GREETINGS.length)] ?? GREETINGS[0];
}
