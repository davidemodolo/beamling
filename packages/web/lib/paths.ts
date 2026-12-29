const RETURN_PATH = /^\/(onboarding|search|limits|chat\/[0-9a-f-]{36})?$/i;

/** Where to go back to after sign-in or the terms: one of the app's own pages, or the home. */
export function returnPath(value: string | null | undefined): string {
  return value && RETURN_PATH.test(value) ? value : "/";
}

/** The conversation a `/chat/:id` path shows. */
export function chatInPath(pathname: string): string | null {
  return /^\/chat\/([^/]+)$/.exec(pathname)?.[1] ?? null;
}
