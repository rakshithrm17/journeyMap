export interface RectBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface CardLayoutRequest {
  readonly id: string;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly width: number;
  readonly height: number;
  readonly offsetDistance: number;
}

export interface CardLayoutResult {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly wasShifted: boolean;
}

export function rectsOverlap(a: RectBox, b: RectBox, gap = 8): boolean {
  return !(
    a.x + a.w + gap <= b.x ||
    b.x + b.w + gap <= a.x ||
    a.y + a.h + gap <= b.y ||
    b.y + b.h + gap <= a.y
  );
}

/**
 * Deterministic collision-avoidance placer for map photo cards.
 * Keeps cards clear of each other, canvas edges, and reserved title/footer bands.
 */
export function layoutFloatingCards(
  requests: readonly CardLayoutRequest[],
  bounds: {
    readonly width: number;
    readonly height: number;
    readonly safeTop: number;
    readonly safeBottom: number;
    readonly safeX: number;
  },
  gap = 10,
): CardLayoutResult[] {
  const placed: CardLayoutResult[] = [];

  for (const req of requests) {
    const d = req.offsetDistance;
    const candidates: Array<{ x: number; y: number }> = [
      // Above (preferred Polaroid position)
      { x: req.anchorX - req.width / 2, y: req.anchorY - req.height - d },
      // Right
      { x: req.anchorX + d + 6, y: req.anchorY - req.height / 2 },
      // Left
      { x: req.anchorX - req.width - d - 6, y: req.anchorY - req.height / 2 },
      // Below
      { x: req.anchorX - req.width / 2, y: req.anchorY + d + 6 },
      // Diagonals
      { x: req.anchorX + d, y: req.anchorY - req.height - d * 0.4 },
      { x: req.anchorX - req.width - d, y: req.anchorY - req.height - d * 0.4 },
      { x: req.anchorX + d, y: req.anchorY + d * 0.4 },
      { x: req.anchorX - req.width - d, y: req.anchorY + d * 0.4 },
      // Extra wide offsets for tightly clustered cities (e.g. Goa & Gokarna)
      { x: req.anchorX + req.width * 0.7 + d, y: req.anchorY - req.height - d },
      { x: req.anchorX - req.width * 1.4 - d, y: req.anchorY - req.height - d },
      { x: req.anchorX + req.width * 0.7 + d, y: req.anchorY + d },
      { x: req.anchorX - req.width * 1.4 - d, y: req.anchorY + d },
    ];

    const clampBox = (cand: { x: number; y: number }): RectBox => ({
      x: Math.max(
        bounds.safeX,
        Math.min(bounds.width - bounds.safeX - req.width, cand.x),
      ),
      y: Math.max(
        bounds.safeTop,
        Math.min(bounds.height - bounds.safeBottom - req.height, cand.y),
      ),
      w: req.width,
      h: req.height,
    });

    let chosen = clampBox(candidates[0]);
    let chosenIdx = 0;

    for (let i = 0; i < candidates.length; i += 1) {
      const box = clampBox(candidates[i]);
      const collides = placed.some((other) => rectsOverlap(box, other, gap));
      if (!collides) {
        chosen = box;
        chosenIdx = i;
        break;
      }
    }

    // If every preset still collides, nudge downward safely within bounds
    if (placed.some((other) => rectsOverlap(chosen, other, gap))) {
      for (let step = 1; step <= 6; step += 1) {
        const tryBox = clampBox({
          x: req.anchorX + (step % 2 === 0 ? -req.width * 0.8 : req.width * 0.8),
          y: chosen.y + step * 24,
        });
        if (!placed.some((other) => rectsOverlap(tryBox, other, gap))) {
          chosen = tryBox;
          chosenIdx = 1;
          break;
        }
      }
    }

    placed.push({
      id: req.id,
      x: chosen.x,
      y: chosen.y,
      w: chosen.w,
      h: chosen.h,
      anchorX: req.anchorX,
      anchorY: req.anchorY,
      wasShifted: chosenIdx > 0,
    });
  }

  return placed;
}
