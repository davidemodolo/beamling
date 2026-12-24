import { z } from "zod";
import { HOST_RULES, MAX_ROUTING_HOSTS, MODES, SEARCH_PROVIDER_IDS } from "@/lib/contracts";
import { MAX_INSTRUCTIONS_CHARS } from "@/lib/data";
import { isModelId } from "@/lib/provider-catalog";
import { analytics } from "@/lib/server/analytics";
import { eraseAnalyticsNow } from "@/lib/server/analytics-erasure";
import { audit } from "@/lib/server/audit";
import { ApiError, cleanText, json, parseBody } from "@/lib/server/http";
import { ensureSettings, setAnalyticsOptOut, updateSettings } from "@/lib/server/repo";
import { apiRoute } from "@/lib/server/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  llmModel: z.string().max(200).optional(),
  defaultSearchProvider: z.enum(SEARCH_PROVIDER_IDS).optional(),
  defaultMode: z.enum(MODES).optional(),
  analyticsOptOut: z.boolean().optional(),
  openRouter: z
    .object({
      europe: z.boolean(),
      hosts: z.enum(HOST_RULES),
      list: z.array(z.string().regex(/^[a-z0-9][a-z0-9._/-]{0,79}$/)).max(MAX_ROUTING_HOSTS),
    })
    .refine((value) => value.hosts !== "only" || value.list.length > 0, "Pick at least one host.")
    .optional(),
  // An empty string clears them.
  instructions: z
    .string()
    .transform(cleanText)
    .pipe(z.string().trim().max(MAX_INSTRUCTIONS_CHARS, `Personal instructions are limited to ${MAX_INSTRUCTIONS_CHARS.toLocaleString("en")} characters.`))
    .optional(),
});

export const PATCH = apiRoute(async ({ request, user }) => {
  const { analyticsOptOut, ...patch } = await parseBody(request, schema);
  // Validate everything before writing anything, so a rejected request changes nothing.
  if (patch.llmModel && !isModelId(patch.llmModel)) {
    throw new ApiError("MODEL_NOT_ALLOWED", "That is not a model name.", 400);
  }
  if (analyticsOptOut !== undefined) {
    const distinctId = analytics.distinctIdFor(user.id);
    await setAnalyticsOptOut(user.id, analyticsOptOut, distinctId);
    audit(analyticsOptOut ? "analytics_opt_out" : "analytics_opt_in", { userId: user.id, headers: request.headers });
    if (analyticsOptOut && distinctId) await eraseAnalyticsNow(distinctId);
  }
  const previous = patch.defaultSearchProvider ? await ensureSettings(user.id) : null;
  const settings = await updateSettings(user.id, patch);
  if (previous && previous.defaultSearchProvider !== settings.defaultSearchProvider) {
    analytics.capture(user.id, "search_provider_selected", {
      search_provider: settings.defaultSearchProvider,
      previous_provider: previous.defaultSearchProvider,
    });
  }
  return json({ settings });
});
