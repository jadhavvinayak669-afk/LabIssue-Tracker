import { $, api, toast } from "./ui.js";

// A view owns one subscription. Ignore results from routes that have been left.
let current;
export function stopWatching() {
  current = undefined;
}

export function watch(paths, initial, update, onRemoved) {
  const view = $("#view");
  const route = location.hash;
  let snapshot = JSON.stringify(initial);
  let pending = false;
  let failed = false;
  async function check() {
    if (pending || document.hidden || route !== location.hash) return;
    pending = true;
    try {
      const values = await Promise.all(
        paths.map((path) => api(path, "GET", undefined, true)),
      );
      if (current !== check || view !== $("#view") || route !== location.hash)
        return;
      failed = false;
      const next = JSON.stringify(values);
      if (next !== snapshot) {
        update(...values);
        snapshot = next;
      }
    } catch (error) {
      if (current !== check || view !== $("#view") || route !== location.hash)
        return;
      if (onRemoved && [403, 404].includes(error.status)) {
        stopWatching();
        return onRemoved();
      }
      if (current === check && !failed) toast(error.message);
      failed = true;
    } finally {
      pending = false;
    }
  }
  current = check;
}
setInterval(() => current?.(), 5000);
document.addEventListener("visibilitychange", () => current?.());
