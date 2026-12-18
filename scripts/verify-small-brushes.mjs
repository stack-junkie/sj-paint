// Thin SJ brushes at small sizes, where a tip is narrower than a pixel.
export async function verifySmallBrushes(page, check) {
  const marks = await page.evaluate(async () => {
    const { SJ_BRUSHES, changesPaint, createSjStroke } = await import('/src/sj-brushes.js'), least = {};
    const thin = SJ_BRUSHES.filter(b => b.tip === 'round' && b.hardness < 100 && b.tipSize <= 40 && b.scatter === 0 && b.effect === 'paint' && !b.mask && !changesPaint(b));
    for (const brush of thin) for (const size of [3, 5]) for (const y of [20, 20.5]) {
      const canvas = new OffscreenCanvas(160, 40), c = canvas.getContext('2d', { willReadFrequently: true }), stroke = createSjStroke(c, brush, { color: '#000000', size, opacity: 1, seed: 'thin' });
      for (let x = 20; x <= 140; x += 4) stroke.move(x, y, .5, x * 4);
      stroke.end();
      const { data } = c.getImageData(50, 0, 80, 40); let inked = 0;
      for (let x = 0; x < 80; x++) for (let row = 0; row < 40; row++) if (data[(row * 80 + x) * 4 + 3]) { inked++; break; }
      least[brush.id] = Math.min(least[brush.id] ?? 1, inked / 80);
    }
    return least;
  });
  check('a thin soft brush leaves a line at small sizes, on and between pixels', Object.keys(marks).length > 10 && Object.values(marks).every(share => share > .5), marks);
}
