"use client";

import { useAnswerStreams } from "@/lib/answer-streams";
import { useConversations } from "@/lib/store";
import { useSidebar } from "./sidebar-context";
import { Icon } from "./ui/icon";

/** Opens the conversations drawer on small screens; a dot says an answer ended in another chat. */
export function SidebarButton() {
  const { openSidebar } = useSidebar();
  const { unseen } = useAnswerStreams();
  const { conversations } = useConversations();
  const waiting = conversations.some((conversation) => unseen[conversation.id]);
  return (
    <button
      type="button"
      className={`btn btn-ghost btn-icon mobile-only${waiting ? " has-unseen" : ""}`}
      onClick={openSidebar}
      aria-label={waiting ? "Open conversations, new answers" : "Open conversations"}
    >
      <Icon name="menu" size={18} />
    </button>
  );
}
