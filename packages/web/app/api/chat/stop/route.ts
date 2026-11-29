import { z } from "zod";
import { answerChatNow, stopChat } from "@/lib/server/active-chats";
import { json, parseBody } from "@/lib/server/http";
import { apiRoute } from "@/lib/server/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ messageId: z.string().uuid(), action: z.enum(["stop", "answer"]).default("stop") });

export const POST = apiRoute(async ({ request, user }) => {
  const { messageId, action } = await parseBody(request, schema);
  if (action === "answer") return json({ answering: await answerChatNow(user.id, messageId) });
  return json({ stopped: await stopChat(user.id, messageId) });
});
