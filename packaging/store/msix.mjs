import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildArtifact, digest, icon, packagedApp, product, run, validateVersion, version } from './common.mjs';

function findMakeAppx() {
  if (process.env.MAKEAPPX_EXE) return resolve(process.env.MAKEAPPX_EXE);
  const bin = join(process.env['ProgramFiles(x86)'], 'Windows Kits', '10', 'bin');
  if (existsSync(bin)) {
    const versions = readdirSync(bin).filter(name => /^10\.0\.\d+\.\d+$/.test(name));
    for (const sdk of versions.sort((a,b) => b.localeCompare(a,'en',{numeric:true}))) {
      const path = join(bin, sdk, 'x64', 'makeappx.exe');
      if (existsSync(path)) return path;
    }
  }
  throw new Error('Missing MakeAppx.exe. Install the Windows SDK or set MAKEAPPX_EXE.');
}

export function identity(store, env) {
  if (!store) return {
    name: 'StackJunkie.SJPaintPreview', publisher: 'CN=Stack Junkie Preview',
    company: 'Stack Junkie', display: product.build.productName + ' Preview'
  };
  const values = {
    name: env.SJ_MSIX_NAME, publisher: env.SJ_MSIX_PUBLISHER,
    company: env.SJ_MSIX_PUBLISHER_DISPLAY_NAME, display: env.SJ_MSIX_DISPLAY_NAME
  };
  for (const value of Object.values(values)) {
    if (typeof value !== 'string' || !value.trim() || value !== value.trim() || /[\x00-\x1f]/.test(value))
      throw new Error('Set all four Partner Center identity values without surrounding whitespace or control characters.');
  }
  if (!/^[a-z0-9.-]{3,50}$/i.test(values.name) || !values.publisher.startsWith('CN=') || values.publisher.length < 4)
    throw new Error('Invalid Partner Center identity name or publisher.');
  if (values.name === identity(false).name) throw new Error('The preview identity cannot be submitted.');
  return values;
}

export function packageVersion(text, store) {
  const numbers = validateVersion(text);
  if (numbers.some(n => n > 65535)) throw new Error('MSIX version components cannot exceed 65535.');
  if (numbers[0] === 0) {
    if (store) throw new Error('A Microsoft Store upload requires a nonzero major version.');
    numbers[0] = 1;
  }
  return numbers.join('.') + '.0';
}

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function manifest(id, buildVersion) {
  const title = escape(id.display);
  return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">
  <Identity Name="${escape(id.name)}" Publisher="${escape(id.publisher)}" Version="${buildVersion}" ProcessorArchitecture="x64"/>
  <Properties>
    <DisplayName>${title}</DisplayName>
    <PublisherDisplayName>${escape(id.company)}</PublisherDisplayName>
    <Logo>Assets\\Logo50.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0"/>
  </Dependencies>
  <Resources><Resource Language="en-US"/></Resources>
  <Applications>
    <Application Id="SJPaint" Executable="App\\${escape(product.build.productName)}.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="${title}" Description="Draw, paint and edit images in layers"
        Square150x150Logo="Assets\\Logo150.png" Square44x44Logo="Assets\\Logo44.png" BackgroundColor="transparent"/>
    </Application>
  </Applications>
  <Capabilities><rescap:Capability Name="runFullTrust"/></Capabilities>
</Package>
`;
}

async function verifyDirectory(expected, unpacked) {
  for (const entry of readdirSync(expected, { withFileTypes: true })) {
    const source = join(expected, entry.name), result = join(unpacked, entry.name);
    if (entry.isDirectory()) await verifyDirectory(source, result);
    else if (await digest(source) !== await digest(result)) throw new Error('MSIX contents changed: ' + result);
  }
}

export async function makeMsix(store) {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Build this MSIX on Windows x64.');
  const { directory } = packagedApp('win32');
  const buildVersion = packageVersion(version, store);
  const xml = manifest(identity(store, process.env), buildVersion);
  const makeAppx = findMakeAppx();
  const name = `sj-paint-${version}-${store ? 'store' : 'preview'}-x64.msix`;
  await buildArtifact(name, async (work, artifact) => {
    const image = join(work, 'image'), assets = join(image, 'Assets'), extracted = join(work, 'verified');
    mkdirSync(assets, { recursive: true });
    cpSync(directory, join(image, 'App'), { recursive: true });
    writeFileSync(join(image, 'AppxManifest.xml'), xml);
    run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
      fileURLToPath(new URL('./msix-icons.ps1', import.meta.url)), '-InputFile', icon, '-Directory', assets]);
    run(makeAppx, ['pack', '/d', image, '/p', artifact]);
    run(makeAppx, ['unpack', '/p', artifact, '/d', extracted]);
    await verifyDirectory(image, extracted);
    console.log('Verified unpacked MSIX files. Package version ' + buildVersion + ' (unsigned).');
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== '--store'))
    throw new Error('Usage: node packaging/store/msix.mjs [--store]');
  await makeMsix(process.argv[2] === '--store');
}
