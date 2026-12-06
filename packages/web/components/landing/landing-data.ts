import { CONVERSATION_RETENTION_DAYS } from "@/lib/legal";
import { MODE_LABELS, MODES } from "@/lib/modes";
import { MODEL_GROUPS, SEARCH_PROVIDERS } from "@/lib/provider-catalog";
import { orList } from "@/lib/utils";

export const LLM_NAMES = MODEL_GROUPS.map((group) => group.provider.shortName);
export const SEARCH_NAMES = SEARCH_PROVIDERS.map((provider) => provider.shortName);

/** What Beamling does, one line each. */
export const FEATURES = [
  { title: "Cited answers", body: "Every claim carries a number that opens its source in a panel beside the answer." },
  { title: "Three modes", body: `${MODES.map((mode) => MODE_LABELS[mode]).join(", ")}: one search, a planned report, or a research loop of up to 60 searches.` },
  { title: "Search filters", body: "Academic, discussions, video or news; a time window; only the sites you choose." },
  { title: "Links and files", body: "Links in a question are read and cited. Attach images and text files." },
  { title: "Any model", body: "Switch models any time, and retry an answer with another one." },
  { title: "Costs in view", body: "Model, searches, estimated cost and time under every answer." },
  { title: "Personal instructions", body: "Set language, tone and format once for every answer." },
  { title: "Export", body: "Copy an answer, download a chat as Markdown with its sources, or print it." },
];

/** The setup path, step by step. */
export const STEPS = [
  { title: "Sign in with Google.", body: "No password to remember." },
  {
    title: "Add a model key and a search key.",
    body: `Models: ${orList(LLM_NAMES)}. Search: ${orList(SEARCH_NAMES)}. One DeepSeek key covers both.`,
  },
  { title: "Ask.", body: "Pick a mode and check the answer source by source." },
];

export const PRIVACY = [
  { title: "Keys", body: "Your provider keys are encrypted at rest. Requests go straight to your providers, with no markup." },
  { title: "Storage", body: "Chats and settings are stored in the EU, encrypted." },
  { title: "Retention", body: `A chat is deleted ${CONVERSATION_RETENTION_DAYS} days after its last question. Export or delete everything at any time.` },
  { title: "Cookies", body: "No analytics or advertising cookies in your browser." },
  { title: "Code", body: "MIT licensed. Read the code that handles your data." },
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
