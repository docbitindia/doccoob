/**
 * Guards asynchronous work against out-of-order completion. Every request gets
 * a token; only the most recent token is "current", so a slow, outdated worker
 * response can never overwrite a newer result. Cancelling invalidates the
 * in-flight request without starting a new one.
 */
export type RequestGate = {
  begin(): number;
  cancel(): void;
  isCurrent(token: number): boolean;
  readonly active: boolean;
};

export function createRequestGate(): RequestGate {
  let latest = 0;
  let active = false;
  return {
    begin() { latest += 1; active = true; return latest; },
    cancel() { latest += 1; active = false; },
    isCurrent(token) {
      const current = token === latest;
      if (current && active) active = false;
      return current;
    },
    get active() { return active; },
  };
}
