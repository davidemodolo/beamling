import { hkdfSync } from "node:crypto";
import { readFileSync } from "node:fs";

// The compose database (TLS, loopback 5433) as the app role, so row-level security applies.
const DEV_DATABASE_URL = "postgres://beamling_app:beamling-app@127.0.0.1:5433/beamling?sslmode=no-verify";
const DEV_APP_URL = "http://localhost:3000";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export interface PostHogConfig {
  apiKey: string;
  host: string;
  appHost: string;
  salt: string;
  personalApiKey: string;
  projectId: string;
}

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/** Cloud Run, which sets K_SERVICE, stops the CPU between requests unless configured otherwise. */
export const cpuOnlyDuringRequests = (): boolean => Boolean(process.env.K_SERVICE);

function configuredAppUrl(): string | undefined {
  return process.env.APP_URL ?? process.env.OPENROUTER_APP_URL ?? process.env.NEXT_PUBLIC_APP_URL;
}

export function appUrl(): string {
  return (configuredAppUrl() ?? DEV_APP_URL).replace(/\/$/, "");
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function isLocalHost(hostname: string): boolean {
  return LOCAL_HOSTS.has(hostname);
}

function isLocalAppUrl(): boolean {
  const url = parseUrl(appUrl());
  return url !== null && isLocalHost(url.hostname);
}

/** An https origin; plain-http localhost is accepted outside production only, for local fakes. */
function validOrigin(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  const url = parseUrl(raw);
  if (!url) return undefined;
  const local = isLocalHost(url.hostname);
  if (local ? isProduction() : url.protocol !== "https:") return undefined;
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return undefined;
  return url.origin;
}

function posthogIngestionHost(): string | undefined {
  return process.env.POSTHOG_HOST ? validOrigin(process.env.POSTHOG_HOST) : validOrigin("https://eu.i.posthog.com");
}

/** PostHog's app host serves the personal API used for person deletion; ingestion uses the i. host. */
function posthogAppHost(ingestionHost: string): string | undefined {
  if (process.env.POSTHOG_APP_HOST) return validOrigin(process.env.POSTHOG_APP_HOST);
  if (ingestionHost === "https://eu.i.posthog.com") return "https://eu.posthog.com";
  if (ingestionHost === "https://us.i.posthog.com") return "https://us.posthog.com";
  return ingestionHost;
}

/**
 * Analytics is opt-in. `ANALYTICS_ENABLED=false` is the kill switch; without `=true` no events leave
 * the process. Local and test environments therefore stay silent unless explicitly configured.
 */
export function analyticsEnabled(): boolean {
  return process.env.ANALYTICS_ENABLED === "true";
}

/** Capture settings: present only while analytics is enabled. */
export function posthogConfig(): PostHogConfig | null {
  if (!analyticsEnabled()) return null;
  const deletion = posthogDeletionConfig();
  const apiKey = process.env.POSTHOG_API_KEY?.trim();
  if (!deletion || !apiKey) return null;
  return { ...deletion, apiKey };
}

/**
 * Deletion settings ignore the kill switch and the ingestion token: events captured before
 * `ANALYTICS_ENABLED=false` still have to be erasable when their account is deleted.
 */
export function posthogDeletionConfig(): PostHogConfig | null {
  const apiKey = process.env.POSTHOG_API_KEY?.trim() ?? "";
  const salt = process.env.ANALYTICS_SALT?.trim();
  const personalApiKey = process.env.POSTHOG_PERSONAL_API_KEY?.trim();
  const projectId = process.env.POSTHOG_PROJECT_ID?.trim();
  const host = posthogIngestionHost();
  const appHost = host ? posthogAppHost(host) : undefined;
  if (!salt || !personalApiKey || !projectId || !host || !appHost) return null;
  return { apiKey, salt, host, appHost, personalApiKey, projectId };
}

export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL ?? (isProduction() ? undefined : DEV_DATABASE_URL);
}

/**
 * A connection that bypasses a transaction-mode pooler (PgBouncer, Neon `-pooler`), for work
 * that holds a session-level advisory lock. Falls back to DATABASE_URL when unset.
 */
export function databaseDirectUrl(): string | undefined {
  return process.env.DATABASE_URL_DIRECT || databaseUrl();
}

export function databaseSsl(): { rejectUnauthorized: boolean; ca?: string } | undefined {
  if (process.env.DATABASE_SSL !== "true") return undefined;
  const ca =
    process.env.DATABASE_SSL_CA?.replace(/\\n/g, "\n") ||
    (process.env.DATABASE_SSL_CA_FILE ? readFileSync(process.env.DATABASE_SSL_CA_FILE, "utf8") : undefined);
  return {
    rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false",
    ca,
  };
}

// Fixture providers accept any "test-" key, so production only allows them on a local app URL.
export function isFakeProviders(): boolean {
  if (process.env.BEAMLING_FAKE_PROVIDERS !== "1") return false;
  return !isProduction() || isLocalAppUrl();
}

export function secureCookies(): boolean {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (process.env.COOKIE_SECURE === "false") return false;
  if (isProduction()) return !isLocalAppUrl();
  return appUrl().startsWith("https://");
}

/** Attributes of every cookie the server sets; `maxAge` 0 deletes it. */
export function privateCookie(maxAge: number) {
  return { httpOnly: true, sameSite: "lax", secure: secureCookies(), path: "/", maxAge } as const;
}

// The __Host- prefix makes the browser refuse the cookie unless it is Secure, host-only and on path "/".
export function sessionCookieName(): string {
  return secureCookies() ? "__Host-beamling_session" : "beamling_session";
}

export const SESSION_TTL_DAYS = 30;
/** Absolute session lifetime: renewal never extends a session past this age. */
export const SESSION_MAX_AGE_DAYS = 90;

interface MasterKey {
  id: string;
  key: Buffer;
}

function decodeMasterKey(name: string, raw: string): Buffer {
  const decoded = Buffer.from(raw, "base64");
  if (decoded.length !== 32) throw new Error(`${name} must be exactly 32 bytes, base64 encoded.`);
  return decoded;
}

/** The key that wraps new credentials. */
export function currentMasterKey(): MasterKey {
  const raw = process.env.CREDENTIAL_MASTER_KEY;
  if (!raw) {
    throw new Error("CREDENTIAL_MASTER_KEY is not set. Generate one with: openssl rand -base64 32");
  }
  return { id: process.env.CREDENTIAL_MASTER_KEY_ID || "k1", key: decodeMasterKey("CREDENTIAL_MASTER_KEY", raw) };
}

/** Retired keys that can still unwrap credentials, as "id:base64,id:base64", until they are re-wrapped. */
export function previousMasterKeys(): MasterKey[] {
  const raw = process.env.CREDENTIAL_PREVIOUS_MASTER_KEYS?.trim();
  if (!raw) return [];
  return raw.split(",").map((entry) => {
    const separator = entry.indexOf(":");
    const id = entry.slice(0, separator).trim();
    if (separator <= 0 || !id) throw new Error("CREDENTIAL_PREVIOUS_MASTER_KEYS entries must look like id:base64key.");
    return { id, key: decodeMasterKey(`CREDENTIAL_PREVIOUS_MASTER_KEYS (${id})`, entry.slice(separator + 1).trim()) };
  });
}

export function masterKeyById(id: string): Buffer {
  const current = currentMasterKey();
  if (current.id === id) return current.key;
  const previous = previousMasterKeys().find((candidate) => candidate.id === id);
  if (!previous) throw new Error(`No master key with id "${id}" is configured.`);
  return previous.key;
}

function positiveInt(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function nonNegativeInt(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

/**
 * Number of trusted reverse proxies in front of the app; the client IP is read from that position in
 * X-Forwarded-For. 0 ignores the header, so every client shares one per-IP bucket.
 */
export function trustedProxyHops(): number {
  return nonNegativeInt(process.env.TRUSTED_PROXY_HOPS) ?? 1;
}

export function maxConcurrentChats(): number {
  return positiveInt("MAX_CONCURRENT_CHATS", 50);
}

/** Fairness guard: one account cannot occupy every global answer slot. */
export function maxConcurrentChatsPerUser(): number {
  return positiveInt("MAX_CONCURRENT_CHATS_PER_USER", 4);
}

/** Database size at which new questions pause for everyone, below the hosting plan's storage cap. */
export function databaseSizeLimitBytes(): number {
  return positiveInt("DATABASE_SIZE_LIMIT_MB", 850) * 1024 * 1024;
}

/** Optional platform connection ceiling, used only for a startup safety warning. */
export function platformConnectionLimit(): number | undefined {
  const value = nonNegativeInt(process.env.PLATFORM_CONNECTION_LIMIT);
  return value && value > 0 ? value : undefined;
}

export function loginsPerIpPerHour(): number {
  return positiveInt("LOGINS_PER_IP_PER_HOUR", 60);
}

export function authCallbacksPerIpPerHour(): number {
  return positiveInt("AUTH_CALLBACKS_PER_IP_PER_HOUR", 120);
}

export type SignupMode = "open" | "allowlist" | "paused";

/**
 * Safe default: a production deployment accepts only invited addresses until the operator
 * explicitly opts into open registration. Local development stays open.
 */
export function signupMode(): SignupMode {
  const value = process.env.SIGNUP_MODE;
  if (value === "open" || value === "allowlist" || value === "paused") return value;
  return isProduction() ? "allowlist" : "open";
}

function csv(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

export function signupAllowedEmails(): string[] {
  return csv(process.env.SIGNUP_ALLOWED_EMAILS);
}

export function signupAllowedDomains(): string[] {
  return csv(process.env.SIGNUP_ALLOWED_EMAIL_DOMAINS).map((domain) => domain.replace(/^@/, ""));
}

/** Exact addresses or a domain suffix. An empty allowlist admits nobody. */
export function signupEmailAllowed(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes("@")) return false;
  const domain = normalized.slice(normalized.lastIndexOf("@") + 1);
  return (
    signupAllowedEmails().includes(normalized) ||
    signupAllowedDomains().some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`))
  );
}

export function signupsPerIpPerHour(): number {
  return positiveInt("SIGNUPS_PER_IP_PER_HOUR", 10);
}

export const OIDC_TRANSACTION_TTL_SECONDS = 600;

export function oidcIssuer(): string {
  return (process.env.OIDC_ISSUER ?? "https://accounts.google.com").replace(/\/$/, "");
}

export function oidcClientId(): string {
  return process.env.OIDC_CLIENT_ID ?? "";
}

export function oidcClientSecret(): string {
  return process.env.OIDC_CLIENT_SECRET ?? "";
}

export function oidcRedirectUri(): string {
  return process.env.OIDC_REDIRECT_URI ?? `${appUrl()}/api/auth/callback/google`;
}

export function authSecret(): Buffer {
  const raw = process.env.AUTH_SECRET;
  if (!raw) throw new Error("AUTH_SECRET is not set. Generate one with: openssl rand -base64 32");
  const decoded = Buffer.from(raw, "base64");
  if (decoded.length !== 32) throw new Error("AUTH_SECRET must be exactly 32 bytes, base64 encoded.");
  return decoded;
}

// Keyed by purpose and secret, so a changed AUTH_SECRET never reuses a key derived from the old one.
const subkeys = new Map<string, Buffer>();

/**
 * A separate 32-byte key per use of AUTH_SECRET (HKDF-SHA256), so the OIDC transaction cookie and
 * the IP hashes never share a key.
 */
export function authSubkey(purpose: "oidc-transaction" | "ip-hash" | "credential-fingerprint" | "provider-slot"): Buffer {
  const cacheKey = `${purpose}:${process.env.AUTH_SECRET}`;
  let key = subkeys.get(cacheKey);
  if (!key) {
    key = Buffer.from(hkdfSync("sha256", authSecret(), Buffer.alloc(0), `beamling:auth-secret:v1:${purpose}`, 32));
    subkeys.set(cacheKey, key);
  }
  return key;
}

export function newAccountsPerHour(): number {
  return positiveInt("NEW_ACCOUNTS_PER_HOUR", 200);
}

export function oidcTransactionCookieName(): string {
  return secureCookies() ? "__Host-beamling_oidc" : "beamling_oidc";
}

export const INTERNAL_SECRET_MIN_BYTES = 32;

/** Operator secrets are accepted only when long enough; otherwise the endpoint stays disabled. */
export function internalSecret(name: "KILL_SWITCH_SECRET" | "METRICS_SECRET"): string | undefined {
  const value = process.env[name]?.trim();
  return value && Buffer.byteLength(value, "utf8") >= INTERNAL_SECRET_MIN_BYTES ? value : undefined;
}

export function kmsProvider(): "env" | "aws" | "gcp" {
  const value = process.env.KMS_PROVIDER ?? "env";
  if (value === "env" || value === "aws" || value === "gcp") return value;
  throw new Error("KMS_PROVIDER must be env, aws or gcp.");
}

export interface GcpServiceAccount {
  client_email: string;
  private_key: string;
}

/**
 * A service-account key passed as a secret, for hosts that cannot mount a credentials file.
 * Workload Identity and GOOGLE_APPLICATION_CREDENTIALS remain supported when this is absent.
 */
export function gcpCredentials(): GcpServiceAccount | undefined {
  const raw = process.env.GCP_KMS_CREDENTIALS?.trim();
  if (!raw) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("GCP_KMS_CREDENTIALS must be a JSON service-account key.");
  }
  const candidate = value as Partial<Record<keyof GcpServiceAccount, unknown>> | null;
  if (typeof candidate?.client_email !== "string" || typeof candidate.private_key !== "string" || !candidate.client_email || !candidate.private_key) {
    throw new Error("GCP_KMS_CREDENTIALS must contain client_email and private_key.");
  }
  return { client_email: candidate.client_email, private_key: candidate.private_key };
}

function databaseHost(): { hostname: string; password: string } | null {
  const url = parseUrl(process.env.DATABASE_URL ?? "");
  return url ? { hostname: url.hostname, password: decodeURIComponent(url.password) } : null;
}

/** Returns the configuration problems that must stop a production server from starting. */
export function productionConfigErrors(): string[] {
  if (!isProduction()) return [];
  const errors: string[] = [];
  if (!process.env.DATABASE_URL) errors.push("DATABASE_URL is required.");
  // Neon names its transaction-mode pooler host "<endpoint>-pooler". Session-scoped advisory
  // locks (migrations, shutdown worker) need a direct connection beside it.
  const isPoolerHost = (value: string | undefined) => Boolean(parseUrl(value ?? "")?.hostname.includes("-pooler"));
  if (isPoolerHost(process.env.DATABASE_URL) && !process.env.DATABASE_URL_DIRECT) {
    errors.push("DATABASE_URL_DIRECT is required when DATABASE_URL points at a connection pooler.");
  }
  if (isPoolerHost(process.env.DATABASE_URL_DIRECT)) {
    errors.push("DATABASE_URL_DIRECT must be a direct connection, not a connection pooler.");
  }

  // APP_URL is the public origin for same-origin checks, cookies and OIDC redirects. Unlike the
  // development fallback, production may not infer it from a provider-specific alias.
  const configured = process.env.APP_URL;
  const url = configured ? parseUrl(configured) : null;
  if (!configured) {
    errors.push("APP_URL is required (the public URL of this deployment).");
  } else if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) {
    errors.push("APP_URL must be an absolute http(s) URL.");
  } else if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    errors.push("APP_URL must be an origin only, without credentials, a path, query or fragment.");
  } else if (!isLocalHost(url.hostname)) {
    if (url.protocol !== "https:") errors.push("APP_URL must use https:// outside localhost.");
    if (process.env.COOKIE_SECURE === "false") errors.push("COOKIE_SECURE=false is only allowed on localhost.");
    if (nonNegativeInt(process.env.TRUSTED_PROXY_HOPS) === undefined) {
      errors.push(
        "TRUSTED_PROXY_HOPS is required outside localhost: the number of reverse proxies that append to X-Forwarded-For.",
      );
    }
  }

  try {
    authSecret();
  } catch (error) {
    errors.push((error as Error).message);
  }
  if (!process.env.OIDC_CLIENT_ID) errors.push("OIDC_CLIENT_ID is required.");
  if (!process.env.OIDC_CLIENT_SECRET) errors.push("OIDC_CLIENT_SECRET is required.");
  try {
    const issuer = parseUrl(oidcIssuer());
    if (!issuer || (issuer.protocol !== "https:" && !isLocalAppUrl())) {
      errors.push("OIDC_ISSUER must be an https URL outside localhost.");
    }
    if (issuer && (issuer.username || issuer.password)) {
      errors.push("OIDC_ISSUER must not contain credentials.");
    }
    if (url && !isLocalHost(url.hostname) && issuer && issuer.origin !== "https://accounts.google.com") {
      errors.push("OIDC_ISSUER must be https://accounts.google.com outside localhost (Google-only alpha).");
    }
  } catch (error) {
    errors.push((error as Error).message);
  }
  if (url && !isLocalHost(url.hostname)) {
    if (!process.env.LEGAL_ENTITY?.trim()) {
      errors.push("LEGAL_ENTITY is required outside localhost so the privacy policy names its controller.");
    }
    const contact = process.env.LEGAL_CONTACT_EMAIL?.trim();
    if (!contact || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
      errors.push("LEGAL_CONTACT_EMAIL must be a monitored email address outside localhost.");
    }
    const info = process.env.LEGAL_INFO_EMAIL?.trim();
    if (info && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(info)) errors.push("LEGAL_INFO_EMAIL must be an email address.");
    // A private, non-commercial operator may publish only a name and email; a business must give
    // its registered address alongside its VAT number.
    if (process.env.LEGAL_VAT_ID?.trim() && !process.env.LEGAL_ADDRESS?.trim()) {
      errors.push("LEGAL_ADDRESS is required when LEGAL_VAT_ID is set: a business must publish its registered address.");
    }
    const smtp = smtpUrl();
    if (smtp) {
      try {
        const url = new URL(smtp);
        if (url.protocol !== "smtp:" && url.protocol !== "smtps:") errors.push("SMTP_URL must use smtp:// or smtps://.");
      } catch {
        errors.push("SMTP_URL must be a valid smtp:// or smtps:// URL.");
      }
      if (!mailFrom()) errors.push("MAIL_FROM is required when SMTP_URL is set.");
      if (!process.env.LEGAL_MAIL_PROVIDER?.trim()) {
        errors.push("LEGAL_MAIL_PROVIDER is required when SMTP_URL is set, so the data processors page names it.");
      }
    }
    for (const name of ["LEGAL_LOG_RETENTION_DAYS", "LEGAL_BACKUP_RETENTION_DAYS"]) {
      const value = process.env[name];
      if (value !== undefined && !(Number.isInteger(Number(value)) && Number(value) > 0)) {
        errors.push(`${name} must be a positive whole number of days.`);
      }
    }
  }
  const signup = process.env.SIGNUP_MODE;
  if (signup !== undefined && signup !== "open" && signup !== "allowlist" && signup !== "paused") {
    errors.push("SIGNUP_MODE must be open, allowlist or paused.");
  }
  if (url) {
    const redirect = parseUrl(oidcRedirectUri());
    if (!redirect) {
      errors.push("OIDC_REDIRECT_URI must be an absolute URL.");
    } else {
      if (redirect.origin !== url.origin) errors.push("OIDC_REDIRECT_URI must use the same origin as APP_URL.");
      if (redirect.pathname !== "/api/auth/callback/google") {
        errors.push("OIDC_REDIRECT_URI must end at /api/auth/callback/google.");
      }
    }
  }
  try {
    const provider = kmsProvider();
    if (provider === "env" && !isLocalAppUrl()) errors.push("KMS_PROVIDER=env is not allowed outside localhost.");
    if (provider === "aws" && !process.env.KMS_KEY_ID) errors.push("KMS_KEY_ID is required for the AWS KMS adapter.");
    if (provider === "gcp" && !process.env.KMS_KEY_NAME) errors.push("KMS_KEY_NAME is required for the GCP KMS adapter.");
    if (provider === "gcp") gcpCredentials();
    if (provider === "env") {
      currentMasterKey();
      previousMasterKeys();
    }
  } catch (error) {
    errors.push((error as Error).message);
  }
  if (process.env.BEAMLING_FAKE_PROVIDERS === "1" && !isLocalAppUrl()) {
    errors.push("BEAMLING_FAKE_PROVIDERS=1 is only allowed when APP_URL is a localhost URL.");
  }
  errors.push(...analyticsConfigErrors());
  return errors;
}

function analyticsConfigErrors(): string[] {
  const flag = process.env.ANALYTICS_ENABLED;
  if (flag && flag !== "true" && flag !== "false") {
    return ["ANALYTICS_ENABLED must be exactly true or false."];
  }
  const errors: string[] = [];
  const deletionVarsPresent = Boolean(
    process.env.POSTHOG_PERSONAL_API_KEY?.trim() ||
      process.env.POSTHOG_PROJECT_ID?.trim() ||
      process.env.ANALYTICS_SALT?.trim(),
  );
  if (deletionVarsPresent && !posthogDeletionConfig()) {
    errors.push(
      "PostHog deletion configuration is incomplete: set POSTHOG_PERSONAL_API_KEY, POSTHOG_PROJECT_ID, ANALYTICS_SALT, POSTHOG_HOST and POSTHOG_APP_HOST so account deletion can erase events.",
    );
  }
  if (!analyticsEnabled()) return errors;
  if (!process.env.POSTHOG_API_KEY?.trim()) errors.push("POSTHOG_API_KEY is required when analytics is enabled.");
  if (!process.env.POSTHOG_PERSONAL_API_KEY?.trim()) {
    errors.push("POSTHOG_PERSONAL_API_KEY is required when analytics is enabled, so account deletion can remove events.");
  }
  if (!process.env.POSTHOG_PROJECT_ID?.trim()) {
    errors.push("POSTHOG_PROJECT_ID is required when analytics is enabled.");
  } else if (!/^\d+$/.test(process.env.POSTHOG_PROJECT_ID.trim())) {
    errors.push("POSTHOG_PROJECT_ID must be numeric.");
  }
  const salt = process.env.ANALYTICS_SALT?.trim();
  if (!salt || Buffer.byteLength(salt, "utf8") < 32) {
    errors.push("ANALYTICS_SALT must be at least 32 bytes when analytics is enabled.");
  }
  if (!posthogIngestionHost()) errors.push("POSTHOG_HOST must be an https origin outside localhost.");
  if (process.env.POSTHOG_APP_HOST && !validOrigin(process.env.POSTHOG_APP_HOST)) {
    errors.push("POSTHOG_APP_HOST must be an https origin outside localhost.");
  }
  return errors;
}

/** SMTP connection for service notices (smtp:// with STARTTLS or smtps://), or null when mail is off. */
export function smtpUrl(): string | null {
  return process.env.SMTP_URL?.trim() || null;
}

/** Sender address for service notices. */
export function mailFrom(): string | null {
  return process.env.MAIL_FROM?.trim() || null;
}

/** True when service notices can be emailed. */
export function mailConfigured(): boolean {
  return Boolean(smtpUrl() && mailFrom());
}

/** Risky but legal production settings, logged at startup. */
export function productionConfigWarnings(): string[] {
  if (!isProduction() || isLocalAppUrl()) return [];
  const warnings: string[] = [];
  const maxChats = maxConcurrentChats();
  const connectionLimit = platformConnectionLimit();
  if (connectionLimit && maxChats >= connectionLimit) {
    warnings.push(
      `MAX_CONCURRENT_CHATS=${maxChats} is not below PLATFORM_CONNECTION_LIMIT=${connectionLimit}; health checks and ordinary requests may be locked out.`,
    );
  }
  if (signupMode() === "allowlist" && !signupAllowedEmails().length && !signupAllowedDomains().length) {
    warnings.push("SIGNUP_MODE=allowlist has no allowed emails or domains; all new sign-ups are paused.");
  }
  const database = databaseHost();
  if (database && !isLocalHost(database.hostname) && database.hostname !== "db") {
    if (process.env.DATABASE_SSL !== "true") warnings.push("DATABASE_SSL is off for a remote database.");
    if (process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === "false") {
      warnings.push("DATABASE_SSL_REJECT_UNAUTHORIZED=false disables certificate checks.");
    }
  }
  if (database?.password === "beamling") warnings.push("The database uses the default local password.");
  if (trustedProxyHops() === 0) warnings.push("TRUSTED_PROXY_HOPS=0: per-IP limits are shared by every client.");
  if (!mailConfigured()) warnings.push("SMTP_URL/MAIL_FROM are not set; a service shutdown cannot email its notice.");
  for (const name of ["KILL_SWITCH_SECRET", "METRICS_SECRET"] as const) {
    if (!internalSecret(name)) {
      warnings.push(`${name} is missing or shorter than ${INTERNAL_SECRET_MIN_BYTES} bytes; its internal endpoint is disabled.`);
    }
  }
  return warnings;
}
