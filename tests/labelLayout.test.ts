import { describe, expect, it } from 'vitest';
import { layoutFloatingCards, rectsOverlap } from '../src/utils/labelLayout';

describe('layoutFloatingCards (smart Polaroid collision avoidance)', () => {
  it('fans apart tightly clustered cards like Goa and Gokarna without overlapping', () => {
    const cards = layoutFloatingCards(
      [
        { id: 'goa', anchorX: 120, anchorY: 220, width: 78, height: 98, offsetDistance: 12 },
        { id: 'gokarna', anchorX: 126, anchorY: 234, width: 78, height: 98, offsetDistance: 12 },
      ],
      { width: 380, height: 640, safeTop: 84, safeBottom: 78, safeX: 14 },
      10,
    );

    expect(cards).toHaveLength(2);
    expect(rectsOverlap(cards[0], cards[1], 4)).toBe(false);
    // Neither card may cover the top title banner or bottom footer
    for (const c of cards) {
      expect(c.y).toBeGreaterThanOrEqual(84);
      expect(c.y + c.h).toBeLessThanOrEqual(640 - 78);
    }
  });
});
