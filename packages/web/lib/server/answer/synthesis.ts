import type { Mode } from "../../types";
import { newCitations, takeLetters } from "../citations";
import { AnswerStream, splitEvidence, withEvidence } from "../evidence";
import { detectLanguage } from "../language";
import { deepPrompt, deeperPrompt, quickPrompt, type Prompt } from "../prompts";
import { chat } from "../providers";
import type { ChatResult } from "../providers/llm";
import { addUsage, askedQuestion, imageParts, promptMessages, type PreparedChat, type RunContext, type RunState } from "./context";

const SYNTHESIS_MAX_TOKENS: Record<Mode, number> = { quick: 8192, deep: 16384, deeper: 24576 };

function synthesisPrompt(prepared: PreparedChat, state: RunState, queries: string[]): Prompt {
  const { history } = prepared;
  const question = askedQuestion(prepared);
  const language = prepared.question ? detectLanguage(prepared.question) : undefined;
  const common = { question, sources: state.sources, history, language, images: prepared.imageIds, instructions: prepared.instructions };
  switch (prepared.mode) {
    case "deeper":
      return deeperPrompt({ ...common, queries });
    case "deep":
      return deepPrompt({ ...common, subqueries: queries });
    case "quick":
      return quickPrompt(common);
  }
}

/**
 * Streams the final answer, emits citations as they complete and adds the quoted passages to the
 * sources. Returns whether the answer was cut at the length limit.
 */
export async function streamSynthesis(ctx: RunContext, state: RunState, queries: string[]): Promise<{ truncated: boolean }> {
  const { prepared, signal, emit } = ctx;
  emit("stage", { stage: "writing", detail: `Writing with ${prepared.llm.name}` });
  const seen = new Set<number>();
  const stream = new AnswerStream(state.sources.length);
  const show = (text: string) => {
    if (!text) return;
    state.content += text;
    emit("delta", { text });
    // A citation can only complete in text that contains its closing bracket.
    if (!text.includes("]")) return;
    for (const position of newCitations(state.content, state.sources.length, seen)) {
      emit("citation", { position });
    }
  };
  let result: ChatResult | undefined;
  try {
    result = await chat({
      purpose: "answer",
      key: prepared.llmKey,
      model: prepared.llm,
      routing: prepared.routing,
      messages: promptMessages(synthesisPrompt(prepared, state, queries), imageParts(prepared)),
      maxTokens: SYNTHESIS_MAX_TOKENS[prepared.mode],
      signal,
      onReasoning: (text) => {
        state.reasoning += text;
        emit("reasoning", { text });
      },
      onDelta: (delta) => {
        const wasAnswered = stream.answered;
        const text = stream.push(delta);
        if (stream.answered && !wasAnswered) emit("stage", { stage: "writing", detail: "Quoting the sources" });
        show(text);
      },
    });
    show(stream.end());
  } catch (error) {
    // Stopped or failed while quoting: the answer itself is whole, so it is kept as complete.
    if (!stream.answered) {
      show(stream.end());
      throw error;
    }
  }
  if (result) {
    addUsage(state, result);
    state.resolvedModel = result.model;
    state.upstreamProvider = result.provider;
  }
  const { answer, block } = splitEvidence(result?.content || stream.text);
  const { text, marks } = takeLetters(answer, state.sources.length);
  state.content = text;
  state.sources = withEvidence(state.sources, marks, block);
  return { truncated: result?.finishReason === "length" && !stream.answered };
}
