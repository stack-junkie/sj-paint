// One quick stroke with every SJ brush, and thin ones at small sizes, where a tip is narrower than a pixel.
export async function verifySmallBrushes(page, check) {
  const idle = await page.evaluate(async () => {
    const { SJ_BRUSHES, createSjStroke } = await import('/src/sj-brushes.js'), idle = [];
    for (const brush of SJ_BRUSHES) {
      // Half the canvas has paint with an edge in it, for brushes that work on paint that is already there.
      const canvas = new OffscreenCanvas(120, 50), c = canvas.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#806040'; c.fillRect(60, 0, 30, 50); c.fillStyle = '#c0d0e0'; c.fillRect(90, 0, 30, 50);
      const before = c.getImageData(0, 0, 120, 50).data, stroke = createSjStroke(c, brush, { color: '#2060ff', size: 16, opacity: 1, seed: 'one', cloneFrom: { dx: -20, dy: 0 } });
      for (let x = 10; x <= 110; x += 5) stroke.move(x, 25, .6, x * 4);
      stroke.end();
      if (c.getImageData(0, 0, 120, 50).data.every((v, i) => v === before[i])) idle.push(brush.id);
    }
    return idle;
  });
  check('every built-in SJ brush changes the picture', idle.length === 0, idle);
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
