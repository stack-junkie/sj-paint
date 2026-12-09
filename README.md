# Stack Junkie Paint

Stack Junkie Paint (SJ Paint) is a desktop drawing app for Windows and Linux. The goal is to work and feel like Microsoft Paint on Windows 11, then add SJ Paint tools on top. It is not finished: open [issues](https://github.com/stack-junkie/sj-paint/issues) track what does not match Paint yet.

SJ Paint is independent. It is not affiliated with Microsoft and ships no Microsoft code, icons or models.

![Stack Junkie Paint on Windows](docs/sj-paint.png)

## Download

Get installers from the [latest release](https://github.com/stack-junkie/sj-paint/releases/latest). All builds are x64 and unsigned. There is no automatic update; install a newer release over the old one.

- **Windows**: `sj-paint-<version>-windows-x64-setup.exe` installs for the current user. A portable `.zip` is also attached.
- **Ubuntu, Mint, Debian**: `sj-paint-<version>-linux-amd64.deb`. Install with `sudo apt install ./sj-paint-<version>-linux-amd64.deb`.
- **Other Linux**: extract `sj-paint-<version>-linux-x64.tar.gz` and run `./sj-paint/run-paint.sh`, or `./sj-paint/install-linux.sh` to add a menu entry for your user.

## What it does

- Pencil, fill, text, eraser, color picker and magnifier.
- Nine brushes and 23 shapes with outline and fill styles.
- Rectangle and free-form selection with move, resize, rotate, crop, invert and transparent selection.
- Rotate, flip, resize, skew and canvas resizing.
- Layers with show/hide, duplicate, merge, reorder and a background color.
- Opens and saves PNG, JPEG, BMP, GIF (one frame), WebP and TIFF.
- Opens and saves Microsoft Paint `.paint` projects in the one variant that has been tested. Other variants are rejected with an error.

### SJ Paint tools

Things Microsoft Paint does not have:

- Linux support.
- `.sjpaint` projects, which also keep hidden layers and layer opacity.
- Layer names and layer opacity.
- The SJ bar and quick bar, which hold the tools below and can be customized.
- Magic wand, Magic select and line art fill.
- 30 SJ brushes with a brush editor, stroke smoothing and symmetry. Gradients and snap shapes.
- Pixel art: pixel pen, pixel scale and palette from picture.
- 19 adjustments and filters with previews.
- Layer blend modes, alpha lock, clipping, masks and groups.
- History panel.
- Vectorize to SVG, export PSD and ICO, and open PSD and ICO files.
- Local AI that runs on your CPU with no account: remove background, object select and generative erase. Models are downloaded on first setup from **AI > Set up local AI**.

## Run from source

Use the Node.js version in `.nvmrc`.

```sh
npm ci
npm run build && npm run desktop   # desktop app
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for tests, packaging and how work is tracked.

## License

[MIT](LICENSE). Third-party and model notices are in [ATTRIBUTION.md](ATTRIBUTION.md). Report vulnerabilities as described in [SECURITY.md](SECURITY.md).
