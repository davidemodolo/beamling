import { json } from "@/lib/server/http";
import { currentModels } from "@/lib/server/models";
import { apiRoute } from "@/lib/server/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Every model Beamling lists, the suggested ones first under each provider. */
export const GET = apiRoute(async () => json({ models: await currentModels() }));
