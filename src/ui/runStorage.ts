import { parseSavedRun, serializeSavedRun, type SavedRun } from '../core/save';
import { RUN_SAVE_KEY } from '../data/meta';

/** Loads the run in progress saved in the browser (null if none or unreadable). */
export function loadSavedRun(): SavedRun | null {
  try {
    return parseSavedRun(localStorage.getItem(RUN_SAVE_KEY));
  } catch {
    return null;
  }
}

/** Saves the run in progress; silently ignored when storage is unavailable or full. */
export function storeSavedRun(saved: SavedRun): void {
  try {
    localStorage.setItem(RUN_SAVE_KEY, serializeSavedRun(saved));
  } catch {
    // Private mode or storage full: the run simply can't be resumed later.
  }
}

/** Forgets the saved run (new run started, or the run ended). */
export function clearSavedRun(): void {
  try {
    localStorage.removeItem(RUN_SAVE_KEY);
  } catch {
    // Storage unavailable: nothing to clear.
  }
}
