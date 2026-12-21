// Storage is optional. Only Workers can validate a login.
type Store = "sessionStorage" | "localStorage";

export function readStored(store: Store, key: string) {
  try {
    return window[store].getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(store: Store, key: string, value: string | null) {
  try {
    if (value === null) window[store].removeItem(key);
    else window[store].setItem(key, value);
  } catch {
    // Some browsers deny storage or have no remaining quota. Keep this tab usable.
  }
}
