import type { IconName } from "@/components/ui/icon";
import { CONVERSATION_RETENTION_DAYS } from "@/lib/legal";
import { MODE_HINTS, MODE_ICONS, MODE_LABELS, MODES } from "@/lib/modes";
import { MODEL_GROUPS, SEARCH_PROVIDERS } from "@/lib/provider-catalog";
import { FOCUS_LABELS } from "@/lib/search-scope";
import { orList } from "@/lib/utils";

export const LLM_NAMES = MODEL_GROUPS.map((group) => group.provider.shortName);
export const SEARCH_NAMES = SEARCH_PROVIDERS.map((provider) => provider.shortName);

export const MODE_ROWS = MODES.map((mode) => ({ mode, label: MODE_LABELS[mode], icon: MODE_ICONS[mode], hint: MODE_HINTS[mode] }));

export const FILTER_CHIPS = [FOCUS_LABELS.academic, FOCUS_LABELS.news, "Past week", "site:europa.eu"];

/** The setup path, step by step. */
export const STEPS = [
  { title: "Sign in", body: "With Google. No password to remember." },
  { title: "Add two keys", body: "One for a model provider, one for search. A DeepSeek key covers both." },
  { title: "Ask", body: "Pick a mode and read an answer you can check, source by source." },
];

export const PRIVACY: { icon: IconName; title: string; body: string }[] = [
  { icon: "lock", title: "Encrypted keys", body: "Your provider keys are encrypted at rest. Beamling adds no markup." },
  { icon: "globe", title: "Stored in the EU", body: "Chats and settings stay in the EU, encrypted." },
  { icon: "clock", title: "Chats expire", body: `A chat is deleted ${CONVERSATION_RETENTION_DAYS} days after its last question.` },
  { icon: "download", title: "Yours to take", body: "Export or delete everything at any time." },
  { icon: "eye-off", title: "No ad cookies", body: "No analytics or advertising cookies in your browser." },
  { icon: "github", title: "Open source", body: "MIT licensed. Read the code that handles your data." },
];

export const FAQ = [
  {
    q: "Is it free?",
    a: "Beamling charges nothing. Providers bill you under their own plans.",
  },
  {
    q: "Why my own keys?",
    a: "You choose the providers and deal with them directly. Beamling adds no markup.",
  },
  {
    q: "Who handles limits and billing?",
    a: "Your provider accounts. Limits, costs and data use follow each provider's terms.",
  },
  {
    q: "Can I use Claude, GPT or Gemini?",
    a: `Yes, through OpenRouter. Search runs on ${orList(SEARCH_NAMES)}.`,
  },
  {
    q: "Where is my data?",
    a: "Beamling stores it in the EU, encrypted. Export or delete it any time. What reaches a provider follows its terms.",
  },
];
