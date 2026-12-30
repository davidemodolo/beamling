"use client";

import { useAnswerStreams } from "@/lib/answer-streams";
import { Cube } from "./ui/cubes";

const LABEL = { working: "Answer in progress", ready: "Answer ready", unfinished: "Answer did not finish" };

/** The block on a sidebar chat: an answer is being written, or ended while another chat was open. */
export function AnswerMark({ conversationId }: { conversationId: string }) {
  const { live, unseen } = useAnswerStreams();
  const state = live[conversationId] ? "working" : unseen[conversationId];
  if (!state) return null;
  return (
    <span className={`answer-mark is-${state}`} role="img" aria-label={LABEL[state]} title={LABEL[state]}>
      <Cube moving={state === "working"} />
    </span>
  );
}
