/**
 * Playtest statistics: where finished runs are sent.
 *
 * STATS_ENDPOINT = the "Web app" URL of the Google Apps Script attached to the stats
 * spreadsheet (see docs/MISE_EN_LIGNE.md). Empty = nothing is sent (local dev, or until
 * the spreadsheet exists). Nothing is sent from the dev server (npm run dev), so local
 * tests don't pollute the playtest data.
 */
const SHEET_WEB_APP =
  'https://script.google.com/macros/s/AKfycbxxe6795y0Q8H1Kd_01-EowRtjHH1-xNEPs5A5yMjPgSENbJmMuzHZuRHBFuu5HYpRedQ/exec';

export const STATS_ENDPOINT: string = import.meta.env.DEV ? '' : SHEET_WEB_APP;

/** Version tag written in every row, to compare builds (bump it when you ship changes). */
export const GAME_VERSION = '0.9.0-playtest';

/** Browser storage keys (anonymous player id, opt-out, rows waiting to be sent). */
export const TELEMETRY_KEYS = {
  playerId: 'tour-de-chance.player-id',
  optOut: 'tour-de-chance.stats-opt-out',
  queue: 'tour-de-chance.stats-queue',
} as const;

/** Rows kept while offline (oldest dropped beyond this). */
export const MAX_QUEUED_ROWS = 30;
