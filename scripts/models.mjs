#!/usr/bin/env node
// Writes the model list the app starts with, from the models.dev snapshot in @opencode-ai/models.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { providers } from "@opencode-ai/models/snapshot";
import { modelsFrom } from "../packages/web/lib/models-dev.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(root, "packages/web/lib/generated/models.json");

const models = modelsFrom(providers);
const missing = ["openrouter", "anthropic", "openai", "google", "mistral", "deepseek"].filter(
  (provider) => !models.some((model) => model.provider === provider && model.suggested),
);
if (missing.length) {
  console.error(`No suggested models for: ${missing.join(", ")}. Update SUGGESTED in packages/web/lib/models-dev.ts.`);
  process.exit(1);
}
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(models)}\n`);
console.log(`Wrote ${models.length} models.`);
