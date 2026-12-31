/** Shared local-only store. A denied or full browser must not make the lab unusable.
 * An unreadable record is quarantined until the user explicitly imports a replacement. */
const healthEvent = "wuwa:storage-health";
type Issue = "unreadable" | "temporary";
const issues = new Map<string, Issue>();
function signal(key: string, issue?: Issue) {
  if (issues.get(key) === issue) return;
  if (issue) issues.set(key, issue);
  else issues.delete(key);
  queueMicrotask(() => window.dispatchEvent(new Event(healthEvent)));
}
export function localStorageHealth() {
  if ([...issues.values()].includes("unreadable")) return "unreadable";
  return issues.size ? "temporary" : "saved";
}
export function subscribeStorageHealth(notify: () => void) {
  window.addEventListener(healthEvent, notify);
  return () => window.removeEventListener(healthEvent, notify);
}
export type LocalChange = {
  key: string;
  serialized: string;
  publish: (persistent: boolean) => void;
};
/** Validate first, then write all records before notifying any UI. Failures
 * restore the original raw data and keep the new set together in memory. */
export function writeLocalRecords(
  changes: LocalChange[],
  replaceInvalid = false,
) {
  if (typeof window === "undefined") return false;
  const previous = new Map<string, string | null>();
  let persistent = false;
  try {
    if (
      !replaceInvalid &&
      changes.some((c) => issues.get(c.key) === "unreadable")
    )
      throw new Error("unreadable");
    for (const { key, serialized } of changes) {
      const old = window.localStorage.getItem(key);
      if (old === serialized) continue;
      window.localStorage.setItem(key, serialized);
      previous.set(key, old);
    }
    persistent = true;
  } catch {
    for (const [key, old] of [...previous].reverse()) {
      try {
        if (old === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, old);
      } catch {
        signal(key, "unreadable");
      }
    }
  }
  for (const change of changes) change.publish(persistent);
  return persistent;
}
export function createLocalStore<T>(
  key: string,
  initial: T,
  decode: (s: string) => T | undefined,
  eventName = key + ":changed",
) {
  let snapshot = initial;
  let previous: string | null | undefined;
  let temporary = false;
  function get() {
    if (typeof window === "undefined") return initial;
    if (temporary) return snapshot;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== previous) {
        const parsed = raw === null ? initial : decode(raw);
        snapshot = parsed ?? initial;
        previous = raw;
        signal(key, parsed === undefined ? "unreadable" : undefined);
      }
    } catch {
      temporary = true;
      signal(key, "temporary");
    }
    return snapshot;
  }
  function subscribe(notify: () => void) {
    const external = (e: StorageEvent) => {
      if ((e.key === key || e.key === null) && !temporary) {
        previous = undefined;
        notify();
      }
    };
    window.addEventListener("storage", external);
    window.addEventListener(eventName, notify);
    return () => {
      window.removeEventListener("storage", external);
      window.removeEventListener(eventName, notify);
    };
  }
  function change(value: T): LocalChange {
    get();
    const serialized = JSON.stringify(value);
    const safe = decode(serialized);
    if (safe === undefined)
      throw Error("Valeurs invalides ou sauvegarde trop volumineuse.");
    return {
      key,
      serialized: JSON.stringify(safe),
      publish(persistent) {
        previous = this.serialized;
        snapshot = safe;
        temporary = !persistent;
        signal(key, persistent ? undefined : (issues.get(key) ?? "temporary"));
        queueMicrotask(() => window.dispatchEvent(new Event(eventName)));
      },
    };
  }
  const save = (next: T) => writeLocalRecords([change(next)]);
  return {
    get,
    subscribe,
    change,
    save,
    server: () => initial,
    isTemporary: () => temporary || issues.has(key),
  };
}
/** Only records previously decoded by this application may be recovered. */
export function quarantinedRecords() {
  const values: Record<string, string> = {};
  for (const [key, issue] of issues) {
    if (issue !== "unreadable") continue;
    try {
      const value = window.localStorage.getItem(key);
      if (value !== null) values[key] = value;
    } catch {
      /* the site can still export the in-memory workspace */
    }
  }
  return values;
}
