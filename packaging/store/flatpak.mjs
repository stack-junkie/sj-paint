import { chmodSync, copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildArtifact, digest, icon, packagedApp, product, root, run, version } from './common.mjs';

// Build a local test bundle directly with Flatpak. No Flathub submission files are generated.
export const id = 'io.github.stack_junkie.sj_paint';
export const runtime = '25.08';
const command = product.build.linux.executableName;
export const finishArgs = [
  '--command=' + command, '--socket=wayland', '--socket=fallback-x11', '--share=ipc',
  '--device=dri', '--socket=pulseaudio', '--share=network', '--env=GTK_USE_PORTAL=1',
];

function put(file, data, mode = 0o644) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data, { mode });
}

function copy(source, destination) {
  mkdirSync(dirname(destination), { recursive: true });
  copyFileSync(source, destination);
}

export function metadata(changelog) {
  const release = [...changelog.matchAll(/^## \[(\d+\.\d+\.\d+)] - (\d{4}-\d{2}-\d{2})\s*$/gm)]
    .slice(0, 5).map(([, number, date]) => `    <release version="${number}" date="${date}"/>`);
  const screenshot = release[0]?.includes('version="' + version + '"') ? `
  <screenshots>
    <screenshot type="default">
      <caption>Paint with brushes and layers</caption>
      <image>https://raw.githubusercontent.com/stack-junkie/sj-paint/v${version}/docs/sj-paint.png</image>
    </screenshot>
  </screenshots>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<component type="desktop-application">
  <id>${id}</id>
  <metadata_license>MIT</metadata_license>
  <project_license>MIT</project_license>
  <name>Stack Junkie Paint</name>
  <summary>Draw, paint and edit images in layers</summary>
  <developer id="io.github.stack_junkie"><name>Stack Junkie</name></developer>
  <description>
    <p>Sketch with brushes, build palettes from reference images and adjust
    colors with live previews. Keep layers and masks in an SJ Paint project
    or export a picture to share.</p>
    <p>The searchable tools menu includes drawing aids, retouching filters,
    distortions and textures. Pin frequently used tools to the shortcut bar.</p>
  </description>
  <launchable type="desktop-id">${id}.desktop</launchable>
  <url type="homepage">https://github.com/stack-junkie/sj-paint</url>
  <url type="bugtracker">https://github.com/stack-junkie/sj-paint/issues</url>
  <content_rating type="oars-1.1"/>${screenshot}
  <releases>
${release.join('\n')}
  </releases>
</component>
`;
}

export function stageDesktop(files) {
  const desktop = join(files, 'share', 'applications', id + '.desktop');
  const metainfo = join(files, 'share', 'metainfo', id + '.metainfo.xml');
  const launcher = join(files, 'bin', command);
  put(launcher, '#!/bin/sh\nexec /app/bin/zypak-wrapper /app/sj-paint/sj-paint "$@"\n', 0o755);
  put(desktop, `[Desktop Entry]
Type=Application
Name=Stack Junkie Paint
Comment=Draw, paint and edit images in layers
Exec=${command}
Icon=${id}
Terminal=false
Categories=Graphics;RasterGraphics;2DGraphics;
Keywords=Paint;Drawing;Layers;Brushes;Filters;
`);
  put(metainfo, metadata(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')));
  copy(icon, join(files, 'share', 'icons', 'hicolor', '512x512', 'apps', id + '.png'));
  for (const name of ['LICENSE', 'ATTRIBUTION.md']) copy(join(root, name), join(files, 'share', 'licenses', id, name));
  return { desktop, metainfo, launcher };
}

async function makeFlatpak() {
  if (process.platform !== 'linux' || process.arch !== 'x64') throw new Error('Build this Flatpak on Linux x64.');
  const { directory, executable } = packagedApp('linux');
  await buildArtifact(`sj-paint-${version}-linux-x86_64.flatpak`, async (work, artifact) => {
    const build = join(work, 'build'), repo = join(work, 'repo'), files = join(build, 'files');
    run('flatpak', ['build-init', '--arch=x86_64', '--base=org.electronjs.Electron2.BaseApp',
      '--base-version=' + runtime, build, id, 'org.freedesktop.Sdk', 'org.freedesktop.Platform', runtime]);
    // The wrapper can be a link that only resolves inside the sandbox.
    run('flatpak', ['build', build, 'sh', '-c', 'ls -l /app/bin && test -x /app/bin/zypak-wrapper']);
    const target = join(files, command);
    cpSync(directory, target, { recursive: true, verbatimSymlinks: true });
    for (const file of [executable, 'chrome_crashpad_handler', 'chrome-sandbox']) chmodSync(join(target, file), 0o755);
    const asar = join('resources', 'app.asar');
    if (await digest(join(directory, asar)) !== await digest(join(target, asar)))
      throw new Error('Staged Flatpak payload differs from the packaged app.');
    const { desktop, metainfo, launcher } = stageDesktop(files);
    run('sh', ['-n', launcher]);
    run('desktop-file-validate', [desktop]);
    run('appstreamcli', ['validate', '--no-net', metainfo]);
    run('flatpak', ['build-finish', ...finishArgs, build]);
    run('flatpak', ['build-export', repo, build, 'stable']);
    run('flatpak', ['build-bundle', '--arch=x86_64', '--runtime-repo=https://flathub.org/repo/flathub.flatpakrepo',
      repo, artifact, id, 'stable']);
    const verified = join(work, 'verified');
    run('ostree', ['init', '--repo=' + verified, '--mode=archive-z2']);
    run('flatpak', ['build-import-bundle', verified, artifact]);
    run('flatpak', ['repo', '--metadata=app/' + id + '/x86_64/stable', verified]);
    run('ostree', ['fsck', '--repo=' + verified]);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await makeFlatpak();
