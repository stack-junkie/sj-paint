"""OpenRaster fixtures written with Python's zipfile and zlib only, so no SJ Paint code builds them.
Run: python scripts/generate-ora-fixtures.py   (writes scripts/fixtures/ora-*.ora)"""
import struct
import zipfile
import zlib
from pathlib import Path

OUT = Path(__file__).parent / 'fixtures'

def png(width, height, pixel):
    """An 8-bit RGBA PNG. `pixel(x, y)` returns (r, g, b, a)."""
    def chunk(kind, data):
        body = kind + data
        return struct.pack('>I', len(data)) + body + struct.pack('>I', zlib.crc32(body))
    rows = b''.join(b'\x00' + bytes(v for x in range(width) for v in pixel(x, y)) for y in range(height))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')

def solid(width, height, color):
    return png(width, height, lambda x, y: color)

def write(name, stack_xml, files, width, height):
    with zipfile.ZipFile(OUT / name, 'w') as archive:
        archive.writestr(zipfile.ZipInfo('mimetype'), 'image/openraster', compress_type=zipfile.ZIP_STORED)
        archive.writestr('stack.xml', stack_xml, compress_type=zipfile.ZIP_DEFLATED)
        for path, data in files.items():
            archive.writestr(path, data, compress_type=zipfile.ZIP_DEFLATED)
        archive.writestr('mergedimage.png', solid(width, height, (255, 255, 255, 255)), compress_type=zipfile.ZIP_DEFLATED)
        archive.writestr('Thumbnails/thumbnail.png', solid(max(1, width // 2), max(1, height // 2), (255, 255, 255, 255)), compress_type=zipfile.ZIP_DEFLATED)

# Offsets, a layer larger than the picture, nested stacks, hidden layers and a hidden stack. The first child is the top.
files = {
    'data/base.png': solid(40, 30, (255, 255, 255, 255)),
    'data/top.png': solid(10, 10, (255, 0, 0, 255)),
    'data/big.png': solid(60, 50, (0, 0, 255, 255)),
    'data/inner.png': solid(6, 6, (0, 255, 0, 255)),
    'data/deep.png': png(6, 6, lambda x, y: (10, 20, 30, 128)),
    'data/open.png': solid(4, 4, (200, 100, 50, 255)),
    'data/open2.png': solid(4, 4, (50, 100, 200, 255)),
}
xml = '''<?xml version="1.0" encoding="UTF-8"?>
<image version="0.0.5" w="40" h="30" xres="144" yres="144">
  <stack>
    <layer name="Top &amp; &lt;red&gt; &#233;" src="data/top.png" x="30" y="-3" opacity="0.5" composite-op="svg:multiply"/>
    <stack name="Folder" visibility="hidden" opacity="0.75">
      <layer name="Inner hidden" src="data/inner.png" visibility="hidden" x="2" y="2"/>
      <stack name="Deep" opacity="0.5">
        <layer name="Deep plus" src="data/deep.png" composite-op="svg:plus" x="1" y="1"/>
      </stack>
    </stack>
    <stack name="Open group" opacity="0.8">
      <layer name="Open one" src="data/open.png" x="5" y="5" composite-op="svg:screen"/>
      <layer name="Open two" src="data/open2.png" x="9" y="9"/>
    </stack>
    <layer name="Big" src="data/big.png" x="-10" y="-10" opacity="1.0" visibility="visible"/>
    <layer name="Base" src="data/base.png"/>
  </stack>
</image>
'''
write('ora-independent.ora', xml, files, 40, 30)

# One 4 x 4 layer for every composite-op of the layer stack specification, then one the specification does not list.
OPS = ['svg:src-over', 'svg:multiply', 'svg:screen', 'svg:overlay', 'svg:darken', 'svg:lighten', 'svg:color-dodge', 'svg:color-burn',
       'svg:hard-light', 'svg:soft-light', 'svg:difference', 'svg:color', 'svg:luminosity', 'svg:hue', 'svg:saturation', 'svg:plus',
       'svg:dst-in', 'svg:dst-out', 'svg:src-atop', 'svg:dst-atop', 'svg:exclusion', 'x-unknown:op']
files = {f'data/op{i}.png': solid(4, 4, (i * 10, 255 - i * 10, 7, 255)) for i in range(len(OPS))}
layers = '\n'.join(f'    <layer name="{op}" src="data/op{i}.png" composite-op="{op}"/>' for i, op in reversed(list(enumerate(OPS))))
write('ora-blends.ora', f'<?xml version="1.0" encoding="UTF-8"?>\n<image version="0.0.6" w="4" h="4">\n  <stack>\n{layers}\n  </stack>\n</image>\n', files, 4, 4)
