// Popup UI. Reads exclusively from chrome.storage — never from the
// background worker's in-memory state, since the worker can have been
// restarted since the last detection.

import { STATS_KEY, statsForToday, totalProtected } from "../background/stats";

const todayEl = document.querySelector<HTMLParagraphElement>(".today");

async function render(): Promise<void> {
  const stored = (await chrome.storage.local.get(STATS_KEY))[STATS_KEY];
  // Only today's count is shown: statsForToday() treats anything from an earlier day as zero.
  const total = totalProtected(statsForToday(stored, new Date()));

  if (todayEl && total > 0) {
    todayEl.textContent = `${total} value${total === 1 ? "" : "s"} protected today`;
    todayEl.hidden = false;
  }
}

void render();
