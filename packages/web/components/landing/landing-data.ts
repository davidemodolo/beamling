import { CONVERSATION_RETENTION_DAYS } from "@/lib/legal";
import { MODE_LABELS, MODES } from "@/lib/modes";
import { MODEL_GROUPS, SEARCH_PROVIDERS } from "@/lib/provider-catalog";
import { orList } from "@/lib/utils";

export const LLM_NAMES = MODEL_GROUPS.map((group) => group.provider.shortName);
export const SEARCH_NAMES = SEARCH_PROVIDERS.map((provider) => provider.shortName);

/** The three things worth showing, each next to a piece of the real interface. */
export const SPOTLIGHTS = [
  {
    id: "cited",
    title: "Every claim has its source",
    body: "Answers carry numbered citations. Click one and the page it came from opens beside the answer, so you can check it in place.",
  },
  {
    id: "filters",
    title: "Search where it matters",
    body: "Narrow the next search to academic papers, discussions, video or news, to a time window, or to the sites you trust.",
  },
  {
    id: "modes",
    title: "As deep as the question needs",
    body: `${MODES.map((mode) => MODE_LABELS[mode]).join(", ")}: one search, a planned report, or a research loop of up to 60 searches. Model, searches, cost and time show under every answer.`,
  },
] as const;

/** Everything else, one line each. */
export const FEATURES = [
  { icon: "globe", title: "Links and files", body: "Links in a question are read and cited. Attach images and text files." },
  { icon: "refresh", title: "Any model", body: "Switch models any time, and retry an answer with another one." },
  { icon: "pencil", title: "Personal instructions", body: "Set language, tone and format once for every answer." },
  { icon: "download", title: "Export", body: "Copy an answer, download a chat as Markdown with its sources, or print it." },
] as const;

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
  { icon: "key", title: "Keys", body: "Your provider keys are encrypted at rest. Requests go straight to your providers, with no markup." },
  { icon: "lock", title: "Storage", body: "Chats and settings are stored in the EU, encrypted." },
  { icon: "clock", title: "Retention", body: `A chat is deleted ${CONVERSATION_RETENTION_DAYS} days after its last question. Export or delete everything at any time.` },
  { icon: "eye-off", title: "Cookies", body: "No analytics or advertising cookies in your browser." },
  { icon: "github", title: "Code", body: "MIT licensed. Read the code that handles your data." },
] as const;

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
