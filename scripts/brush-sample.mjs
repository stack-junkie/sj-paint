/**
 * Brushes that together use every tip, effect, texture and kind of stroke the built-in brushes use. Most built-in brushes run
 * the same engine code with other numbers, so a slow check paints with these and not with all of them.
 */
export function brushSample(brushes) {
  const seen = new Set();
  return brushes.filter(b => {
    const uses = [`tip ${b.tip}`, `second tip ${b.secondTip}`, `effect ${b.effect}`, `tones ${b.tones}`, `turn ${b.turn}`, `texture ${b.grain > 0 && `${b.texture} ${b.textureLock}`}`,
      `glow ${b.glow > 0}`, `dash ${b.dash > 0}`, `scatter ${b.scatter > 0}`, `taper ${b.taper > 0} ${b.tip.startsWith('sprig')}`].filter(use => !seen.has(use));
    for (const use of uses) seen.add(use);
    return uses.length > 0;
  });
}
