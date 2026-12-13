import { histogram } from './palette-extract.js';

let bins;
self.onmessage = ({ data }) => {
  try {
    if (data.start) bins = histogram(data.exact);
    if (data.pixels) bins.add(data.pixels);
    if (data.count) {
      const colors = bins.result(data.count);
      self.postMessage({ colors }, [colors.buffer]);
      bins = null;
    } else self.postMessage({ next: true });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
