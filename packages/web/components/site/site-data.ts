import { CONVERSATION_RETENTION_DAYS } from "@/lib/legal";
import { LLM_PROVIDERS, SEARCH_PROVIDERS } from "@/lib/provider-catalog";
import { orList } from "@/lib/utils";

const MODELS = orList(LLM_PROVIDERS.map((provider) => provider.shortName));
const SEARCHES = orList(SEARCH_PROVIDERS.map((provider) => provider.shortName));

export const MORE_FEATURES = [
  { title: "Links and files", body: "Beamling reads up to three links in your question. You can attach images, PDFs and text files." },
  { title: "Voice input", body: "Speak in Italian or English. Your voice becomes text on your device and is never sent." },
  { title: "Your choice of model", body: "Switch at any time, or retry the latest answer with another one." },
  { title: "Charts and documents", body: "Answers can include charts, diagrams and documents to copy or download." },
  { title: "Personal instructions", body: "Set language, tone and format once." },
  { title: "Export", body: "Download a chat as Markdown with its sources, or print it." },
  { title: "Close at hand", body: "Install it as an app, or search from the browser's address bar." },
];

export const NEEDS = [
  { title: "A Google account", body: "To sign in. No password to remember." },
  { title: "A model key", body: `From ${MODELS}.` },
  { title: "A search key", body: `From ${SEARCHES}. One DeepSeek key covers both.` },
  { title: "No keys yet?", body: "Look around first and add them later." },
];

export const WHO_SEES = [
  { title: "Your search provider", body: "Gets the searches made for your question." },
  { title: "Your model provider", body: "Gets the question, recent messages, your instructions, what you attach and the sources." },
  { title: "Beamling", body: "Stores your chats, encrypted. Never stores what is in your attachments." },
  { title: "No one else", body: "No advertising, no analytics cookies. The code is open: check for yourself." },
];

export const RETENTION = `A chat goes ${CONVERSATION_RETENTION_DAYS} days after its last question. You can export or delete everything at any time.`;

export const FAQ = [
  { q: "Is it free?", a: "Beamling charges nothing. Providers bill you under their own plans." },
  { q: "How is it different from a search engine?", a: "A search engine gives you links to read. Beamling works through them and writes the answer, with numbered sources next to what they support." },
  { q: "Why my own keys?", a: "You choose the providers and deal with them directly. Beamling adds no markup." },
  { q: "Can I use Claude, GPT or Gemini?", a: `Yes, with a key from OpenRouter or from the provider itself. Search runs on ${SEARCHES}.` },
  { q: "Can answers be wrong?", a: "Yes. They are written by an AI model, so check the sources: that is why they are there." },
  { q: "Where is my data?", a: "In the EU. Chats, instructions and keys are encrypted. What reaches a provider follows its terms." },
];
