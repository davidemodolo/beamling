import { CONVERSATION_RETENTION_DAYS } from "@/lib/legal";
import { MODEL_GROUPS, SEARCH_PROVIDERS } from "@/lib/provider-catalog";
import { orList } from "@/lib/utils";

const MODELS = orList(MODEL_GROUPS.map((group) => group.provider.shortName));
const SEARCHES = orList(SEARCH_PROVIDERS.map((provider) => provider.shortName));

export const MORE_FEATURES = [
  { title: "Links and files", body: "Links in a question are read and cited. Attach images and text files." },
  { title: "Any model", body: "Switch any time, or retry an answer with another one." },
  { title: "Personal instructions", body: "Set language, tone and format once." },
  { title: "Export", body: "Download a chat as Markdown with its sources, or print it." },
];

export const NEEDS = [
  { title: "A Google account", body: "To sign in. No password to remember." },
  { title: "A model key", body: `From ${MODELS}.` },
  { title: "A search key", body: `From ${SEARCHES}. One DeepSeek key covers both.` },
  { title: "No keys yet?", body: "Look around first and add them later." },
];

export const WHO_SEES = [
  { title: "Your search provider", body: "Gets the searches made for your question." },
  { title: "Your model provider", body: "Gets the question, what you attach and the sources it needs to answer." },
  { title: "Beamling", body: "Stores your chats, encrypted. No advertising or analytics cookies." },
  { title: "Anyone", body: "Can read the code that handles your data." },
];

export const RETENTION = `A chat goes ${CONVERSATION_RETENTION_DAYS} days after its last question. You can export or delete everything at any time.`;

export const FAQ = [
  { q: "Is it free?", a: "Beamling charges nothing. Providers bill you under their own plans." },
  { q: "How is it different from a search engine?", a: "A search engine gives you links to read. Beamling reads them and writes the answer, with the links next to each sentence." },
  { q: "Why my own keys?", a: "You choose the providers and deal with them directly. Beamling adds no markup." },
  { q: "Can I use Claude, GPT or Gemini?", a: `Yes, through OpenRouter. Search runs on ${SEARCHES}.` },
  { q: "Can answers be wrong?", a: "Yes. They are written by an AI model, so check the sources: that is why they are there." },
  { q: "Who handles limits and billing?", a: "Your provider accounts. Limits, costs and data use follow each provider's terms." },
  { q: "Where is my data?", a: "Beamling stores it in the EU, encrypted. What reaches a provider follows its terms." },
];
