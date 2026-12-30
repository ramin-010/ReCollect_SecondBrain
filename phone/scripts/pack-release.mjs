// Puts the release where a server can offer it: release/kaaga.apk with its description kaaga.json beside it. The app's
// updater reads the description (GET /phone/kaaga.json) and installs over itself on the person's tap. Everything but
// the notes is read from the built file itself, so the two can never disagree. build-android.sh release runs this.
// Not in git: 30 MB a version. The server finds the file through KAAGA_APK_PATH (README.md, "Releasing").
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PHONE = path.resolve(import.meta.dirname, '..');
const APK = path.join(PHONE, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const OUT = path.join(PHONE, 'release');
const tools = path.join(PHONE, '.toolchain', 'sdk', 'build-tools', '37.0.0');
const exe = process.platform === 'win32' ? '.exe' : '';

const badging = execFileSync(path.join(tools, `aapt2${exe}`), ['dump', 'badging', APK], { encoding: 'utf8', maxBuffer: 16e6 });
const [, pkg, code, version] = /^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/m.exec(badging) ?? [];
const minSdk = Number(/^(?:minSdkVersion|sdkVersion):'(\d+)'/m.exec(badging)?.[1]);
if (pkg !== 'app.kaaga.phone') throw new Error(`this is ${pkg ?? 'no app'}, not the real one: build it with "release"`);

const notes = JSON.parse(fs.readFileSync(path.join(PHONE, 'release-notes.json'), 'utf8'));
const lines = notes[version];
if (!Array.isArray(lines) || lines.length < 1 || lines.length > 3) throw new Error(`release-notes.json needs one to three lines for ${version}`);

// The version is written in three places; Android reads the first.
for (const [file, has] of [['app.json', (j) => j.expo.version], ['package.json', (j) => j.version]]) {
  const there = has(JSON.parse(fs.readFileSync(path.join(PHONE, file), 'utf8')));
  if (there !== version) throw new Error(`${file} says ${there}, the app says ${version}`);
}

fs.mkdirSync(OUT, { recursive: true });
fs.copyFileSync(APK, path.join(OUT, 'kaaga.apk'));
fs.writeFileSync(path.join(OUT, 'kaaga.json'), `${JSON.stringify({ package: pkg, version, versionCode: Number(code), minSdk, notes: lines, builtAt: new Date().toISOString() }, null, 2)}\n`);
console.log(`release/kaaga.apk: Kaaga ${version} (build ${code}), Android API ${minSdk} and up, ${(fs.statSync(APK).size / 1e6).toFixed(1)} MB`);
