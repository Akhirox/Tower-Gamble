import { newMetaState, parseMetaState, type MetaState } from '../core/meta';
import { META_SAVE_KEY } from '../data/meta';

/** Loads the Camp progress from the browser (a fresh state if missing or unreadable). */
export function loadMeta(): MetaState {
  try {
    return parseMetaState(localStorage.getItem(META_SAVE_KEY));
  } catch {
    return newMetaState();
  }
}

/** Saves the Camp progress; silently ignored when storage is unavailable. */
export function saveMeta(state: MetaState): void {
  try {
    localStorage.setItem(META_SAVE_KEY, JSON.stringify(state));
  } catch {
    // Private mode or storage full: progress lives only for this session.
  }
}
