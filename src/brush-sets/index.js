// Every brush set file, by family. brush-types.js and sj-brushes.js read the brushes from here.
import line from './line.js';
import dryMedia from './dry-media.js';
import paint from './paint.js';
import sprayAndLight from './spray-and-light.js';
import surfaceAndPrint from './surface-and-print.js';
import motifsAndPlace from './motifs-and-place.js';
import revise from './revise.js';
import constructAndMove from './construct-and-move.js';

export const BRUSH_SETS = {
  'Line': line,
  'Dry media': dryMedia,
  'Paint': paint,
  'Spray and light': sprayAndLight,
  'Surface and print': surfaceAndPrint,
  'Motifs and place': motifsAndPlace,
  'Revise': revise,
  'Construct and move': constructAndMove,
};
