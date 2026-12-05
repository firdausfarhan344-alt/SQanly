// Replaces the icon and the version text (product name, description) inside a Windows exe.
// Usage: node scripts/set-exe-icon.js <exe> <icon.ico> [version]   (needs the "resedit" package)
const fs = require('fs');
const ResEdit = require('resedit');

const [exePath, icoPath, version = '0.1.0'] = process.argv.slice(2);
if (!exePath || !icoPath) { console.error('usage: set-exe-icon.js <exe> <ico> [version]'); process.exit(1); }

const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);
const ico = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));

// replace every icon group in the exe (Electron has one, id 1) with the new icon
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const ids = groups.length ? groups.map((g) => [g.id, g.lang]) : [[1, 1033]];
for (const [id, lang] of ids) {
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, ico.icons.map((i) => i.data));
}

// version info: shown in Task Manager and file Properties instead of "Electron"
const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
if (vi) {
  const v = version.split('.').map(Number).concat([0, 0, 0, 0]).slice(0, 4);
  vi.setFileVersion(...v, 1033);
  vi.setProductVersion(...v, 1033);
  vi.setStringValues({ lang: 1033, codepage: 1200 }, {
    ProductName: 'STAnly',
    FileDescription: 'STAnly - Structural Analysis & RC Design',
    InternalName: 'STAnly',
    OriginalFilename: 'STAnly.exe',
    CompanyName: 'STAnly',
    LegalCopyright: '',
    FileVersion: version,
    ProductVersion: version,
  });
  vi.outputToResourceEntries(res.entries);
}

res.outputResource(exe);
fs.writeFileSync(exePath, Buffer.from(exe.generate()));
console.log(`Set icon and version info on ${exePath}`);
