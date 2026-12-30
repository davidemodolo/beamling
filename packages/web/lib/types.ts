export type { BravePlan, CredentialKind, CredentialProvider, CredentialStatus, Mode, SearchFocus, SearchProvider } from "./contracts";
import type { Attachment } from "./attachments";
import type { BravePlan, CredentialKind, CredentialStatus, MessageStatus, Mode, OpenRouterRouting, SearchFocus, SearchProvider } from "./contracts";

type Role = "user" | "assistant";

export type ChatStage =
  | "empty"
  | "queued"
  | "searching"
  | "reading"
  | "writing"
  | "done"
  | "stopped"
  | "no-sources"
  | "error";
export type SearchStatus = "searching" | "done" | "failed";

export interface SearchTrace {
  /** The search query, or the page's URL when `read` is set. */
  query: string;
  status: SearchStatus;
  results?: number;
  /** A page read, not a search. */
  read?: boolean;
}

export interface Passage {
  text: string;
  /** The citations of this source it stands behind: 0 is the first one in the answer. */
  at: number[];
}

export interface Source {
  id: string;
  position: number;
  title: string;
  url: string;
  domain: string;
  snippet: string;
  /** Passages the answer relies on, found word for word in the source. */
  evidence?: Passage[];
  publishedAt?: string;
  /** The search result came with a picture; the browser loads it from /api/sources/{id}/image. */
  hasImage?: boolean;
}

export interface Usage {
  tokensIn: number;
  tokensOut: number;
  /** Generation cost: reported by the provider when it can, otherwise estimated from token prices. */
  costUsd: number;
  /** Search cost estimated from the selected provider's list price. */
  searchCostUsd?: number;
  latencyMs?: number;
  searchRequests?: number;
  /** The search provider selected for this answer. */
  searchProvider?: SearchProvider;
  /** The kind of source searched; "web" when unscoped. */
  searchFocus?: SearchFocus;
  /** The model and upstream host the provider actually used, when it reports them. */
  resolvedModel?: string;
  upstreamProvider?: string;
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  status: MessageStatus;
  createdAt: string;
  mode?: Mode;
  searchProvider?: SearchProvider;
  searchFocus?: SearchFocus;
  sources?: Source[];
  llmModel?: string;
  usage?: Usage;
  errorCode?: string;
  errorMessage?: string;
  noSources?: boolean;
  uncited?: boolean;
  truncated?: boolean;
  degraded?: boolean;
  searchFailures?: number;
  searches?: SearchTrace[];
  reasoning?: string;
  /** Images on a question: id and type only, never the bytes. */
  attachments?: Attachment[];
}

export interface ConversationSummary {
  id: string;
  title: string;
  mode: Mode;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A conversation with its newest page of messages, oldest first. */
export interface Conversation extends ConversationSummary {
  messages: Message[];
  hasMoreMessages: boolean;
}

export interface ConversationPage {
  conversations: ConversationSummary[];
  nextCursor: string | null;
}

export interface Credential {
  id: string;
  kind: CredentialKind;
  provider: string;
  last4: string;
  status: CredentialStatus;
  plan?: BravePlan;
  expiresOn?: string;
  /** Monthly budget, counted from the start of the month or from when it was set. */
  budgetUsd?: number;
  budgetStartedAt?: string;
  spentUsd?: number;
  requests?: number;
  warning?: "budget_80" | "budget_100" | "expiry_14" | "expiry_7" | "expiry_1";
  /** Absent for a key saved without validation. */
  lastValidatedAt?: string;
}

export interface Settings {
  llmModel: string;
  defaultSearchProvider: SearchProvider;
  defaultMode: Mode;
  /** The account objected to product analytics; no events are sent for it. */
  analyticsOptOut: boolean;
  /** Personal instructions for every answer (language, tone, format, sources); empty when unset. */
  instructions: string;
  /** Where OpenRouter may run models. */
  openRouter: OpenRouterRouting;
}

export interface User {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  createdAt: string;
}

export interface AppState extends ConversationPage {
  user: User;
  conversationCount: number;
  credentials: Credential[];
  settings: Settings;
}

/** A company OpenRouter can run a model on. Countries are two-letter codes, as OpenRouter reports them. */
export interface OpenRouterHost {
  slug: string;
  name: string;
  headquarters: string | null;
  datacenters: string[];
}

export interface OpenRouterAccount {
  /** Ids of the models the account may use; null when unknown. */
  allowed: string[] | null;
  hosts: OpenRouterHost[];
}

/** Final event of an answer stream. */
export interface DoneEvent {
  noSources: boolean;
  truncated?: boolean;
  degraded?: boolean;
  searchFailures?: number;
}

/** An account's own usage, shown on the limits page. */
export interface UsageReport {
  storageBytes: number;
  conversations: number;
  questionsThisHour: number;
  questionsToday: number;
  /** Every chat with its stored size, largest first, with decrypted titles for the owner only. */
  chats: StorageChat[];
}

/** A chat's stored size and last activity, for choosing what to delete. */
export interface StorageChat {
  id: string;
  title: string;
  bytes: number;
  questions: number;
  pinned: boolean;
  updatedAt: string;
}
