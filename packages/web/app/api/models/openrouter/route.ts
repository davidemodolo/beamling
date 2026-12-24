import { json } from "@/lib/server/http";
import { openRouterAccount } from "@/lib/server/providers";
import { ensureSettings } from "@/lib/server/repo";
import { providerKey } from "@/lib/server/answer/prepare";
import { apiRoute } from "@/lib/server/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The models the saved OpenRouter key may use and the hosts it can route to. Read when Settings opens. */
export const GET = apiRoute(async ({ user }) => {
  const [{ openRouter }, { key }] = await Promise.all([ensureSettings(user.id), providerKey(user.id, "openrouter")]);
  return json(await openRouterAccount(key, openRouter));
});
