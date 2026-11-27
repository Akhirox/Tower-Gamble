import { describe, expect, it } from 'vitest';
import { ICON_PALETTE, ICONS } from '../src/data/icons';

describe('pixel icons', () => {
  it('are 16 x 16 and only use palette colours', () => {
    for (const [id, rows] of Object.entries(ICONS)) {
      expect(rows.length, id).toBe(16);
      for (const row of rows) {
        expect(row.length, `${id}: "${row}"`).toBe(16);
        for (const ch of row) {
          if (ch !== '.') expect(ICON_PALETTE[ch], `${id}: "${ch}"`).toBeDefined();
        }
      }
    }
  });
});
