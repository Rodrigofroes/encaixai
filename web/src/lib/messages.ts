import type { ConversationMessage } from "@/types/entities/conversationEntity";

/**
 * Junta a página mais nova às mensagens da tela, da mais antiga para a mais nova.
 * `null`: há um buraco entre as duas, e só a página nova pode ser mostrada.
 */
export function mergeNewest(current: ConversationMessage[], newestFirst: ConversationMessage[]) {
  const page = newestFirst.toReversed();
  const ids = new Set(page.map(({ id }) => id));
  const older = current.filter(({ id }) => !ids.has(id));
  if (current.length && older.length === current.length) return null;
  return [...older, ...page];
}

export function mergeOlder(current: ConversationMessage[], newestFirst: ConversationMessage[]) {
  const ids = new Set(current.map(({ id }) => id));
  return [...newestFirst.filter(({ id }) => !ids.has(id)).reverse(), ...current];
}
