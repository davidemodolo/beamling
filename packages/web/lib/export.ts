import { api } from "./api";
import { llmModelName, searchProviderName } from "./provider-catalog";
import { FOCUS_LABELS } from "./search-scope";
import type { Message } from "./types";
import { documentFileName, imageReferencesAsLinks } from "./visuals";

/** Markdown export of answers and whole chats, built in the browser from loaded messages. */

const label = (value: string) => value.replace(/[[\]]/g, "").replace(/\s+/g, " ").trim() || "Source";

function answerDetails(answer: Message): string {
  const focus = answer.searchFocus ?? answer.usage?.searchFocus;
  const provider = answer.searchProvider ?? answer.usage?.searchProvider;
  const parts = [
    new Date(answer.createdAt).toISOString().slice(0, 10),
    answer.llmModel ? llmModelName(answer.llmModel) : null,
    provider ? searchProviderName(provider) : null,
    focus && focus !== "web" ? FOCUS_LABELS[focus] : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

/** One answer: its text with [n] kept, then the numbered sources. */
function answerSection(answer: Message, headingLevel: number): string {
  const sources = answer.sources ?? [];
  const parts = [`_${answerDetails(answer)}_`, imageReferencesAsLinks(answer.content, sources).trim()];
  if (sources.length) {
    const list = [...sources].sort((a, b) => a.position - b.position);
    parts.push(
      `${"#".repeat(headingLevel)} Sources\n\n${list.map((source) => `${source.position}. [${label(source.title)}](<${source.url}>)`).join("\n")}`,
    );
  }
  return parts.filter(Boolean).join("\n\n");
}

const questionText = (question: Message | undefined) => question?.content.trim() || "Question";

/** A Markdown file for one answer and the question it answers. */
export function answerMarkdown(question: Message | undefined, answer: Message): string {
  return `# ${questionText(question).replace(/\s+/g, " ")}\n\n${answerSection(answer, 2)}\n`;
}

/** A Markdown file for a whole chat: every question with its answer, oldest first. */
export function chatMarkdown(title: string, messages: readonly Message[]): string {
  const parts = [`# ${title}`];
  messages.forEach((message, index) => {
    if (message.role !== "assistant" || !message.content.trim()) return;
    const question = messages.slice(0, index).findLast((item) => item.role === "user");
    parts.push(`## ${questionText(question).replace(/\s+/g, " ")}`, answerSection(message, 3));
  });
  return `${parts.join("\n\n")}\n`;
}

export function downloadMarkdown(title: string, markdown: string): void {
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = documentFileName(title);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Every stored message of a chat: the loaded ones plus earlier pages, which stay out of the store. */
export async function allMessages(conversationId: string, loaded: readonly Message[], hasMore: boolean): Promise<Message[]> {
  let messages = [...loaded];
  // A chat holds at most 100 questions, so a few pages; the bound only guards against a loop.
  for (let page = 0; hasMore && messages.length && page < 10; page++) {
    const result = await api<{ messages: Message[]; hasMore: boolean }>(
      `/api/conversations/${conversationId}/messages?before=${encodeURIComponent(messages[0].id)}`,
    );
    const known = new Set(messages.map((message) => message.id));
    messages = [...result.messages.filter((message) => !known.has(message.id)), ...messages];
    hasMore = result.hasMore;
  }
  return messages.filter((message) => message.status !== "streaming" && message.status !== "pending");
}
