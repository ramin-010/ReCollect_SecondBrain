// Checks the phone's own Java (the carried classes and the alarm) without Gradle: Android's aapt2
// makes R from the resources, javac compiles every class against the platform, and the pure rule
// tests run on the PC. The classes that need React Native's own jars (the door's module) are left
// to the Gradle build; small stand-ins take their place here.
// Run: node scripts/check-java.mjs        (uses the JDK 17 and SDK in phone/.toolchain)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PHONE = path.resolve(import.meta.dirname, '..');
const TOOLS = path.join(PHONE, '.toolchain');
const jdk = fs.readdirSync(TOOLS).find((d) => d.startsWith('jdk'));
const bin = (tool) => path.join(TOOLS, jdk, 'bin', `${tool}.exe`);
const sdk = path.join(TOOLS, 'sdk');
const buildTools = path.join(sdk, 'build-tools', fs.readdirSync(path.join(sdk, 'build-tools')).sort().pop());
const androidJar = path.join(sdk, 'platforms', fs.readdirSync(path.join(sdk, 'platforms')).sort().pop(), 'android.jar');

// The phone's parts are one local Expo module: its Java, its resources; the pure rule tests sit beside it.
const main = path.join(PHONE, 'modules', 'kaaga-device', 'android', 'src', 'main');
const javaDir = path.join(main, 'java', 'app', 'kaaga', 'device');
const resDir = path.join(main, 'res');
const testDir = path.join(PHONE, 'modules', 'kaaga-device', 'test');

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'kaaga-java-'));
const run = (file, args, opts = {}) => execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });

// 1. R, from the resources.
const manifest = path.join(out, 'AndroidManifest.xml');
fs.writeFileSync(manifest, '<?xml version="1.0" encoding="utf-8"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="app.kaaga.device"><application /></manifest>\n');
run(path.join(buildTools, 'aapt2.exe'), ['compile', '--dir', resDir, '-o', path.join(out, 'res.zip')]);
run(path.join(buildTools, 'aapt2.exe'), ['link', '-I', androidJar, '--manifest', manifest, '--java', path.join(out, 'gen'), '--min-sdk-version', '26', '--target-sdk-version', '34', '-o', path.join(out, 'res.apk'), path.join(out, 'res.zip')]);

// 2. Stand-ins for what Gradle and React Native provide.
const stubs = path.join(out, 'stubs', 'app', 'kaaga', 'device');
fs.mkdirSync(stubs, { recursive: true });
const NEEDS_REACT = /com\.facebook\.react|expo\.modules/;
const sources = [];
const left = [];
for (const name of fs.readdirSync(javaDir).filter((f) => f.endsWith('.java'))) {
  const file = path.join(javaDir, name);
  if (NEEDS_REACT.test(fs.readFileSync(file, 'utf8'))) left.push(name);
  else sources.push(file);
}
const stub = (name, body) => {
  if (sources.some((s) => path.basename(s) === `${name}.java`)) return;
  const file = path.join(stubs, `${name}.java`);
  fs.writeFileSync(file, `package app.kaaga.device;\n${body}\n`);
  sources.push(file);
};
stub('BuildConfig', 'public final class BuildConfig { public static final String VERSION = "1.0.0"; public static final int VERSION_CODE = 1; public static final boolean QA = false; }');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.java') ? [path.join(dir, e.name)] : []));
sources.push(...walk(path.join(out, 'gen')));

// 3. Every class compiles against the platform.
const classes = path.join(out, 'classes');
fs.mkdirSync(classes);
let failed = false;
try {
  run(bin('javac'), ['--release', '11', '-encoding', 'UTF-8', '-Xlint:-options', '-nowarn', '-classpath', androidJar, '-d', classes, ...sources]);
  console.log(`compiled ${sources.length} files from ${path.relative(PHONE, javaDir)} against ${path.basename(path.dirname(androidJar))}${left.length ? ` (left to Gradle: ${left.join(', ')})` : ''}`);
} catch (err) {
  failed = true;
  console.log(String(err.stdout ?? '') + String(err.stderr ?? ''));
}

// 4. The pure rules, run on the PC.
let passed = 0;
let wrong = 0;
if (!failed) {
  const tests = fs.readdirSync(testDir).filter((f) => f.endsWith('Test.java'));
  const testOut = path.join(out, 'tests');
  fs.mkdirSync(testOut);
  run(bin('javac'), ['--release', '11', '-encoding', 'UTF-8', '-Xlint:-options', '-nowarn', '-classpath', classes, '-d', testOut, ...tests.map((t) => path.join(testDir, t))]);
  for (const t of tests) {
    const cls = fs.readFileSync(path.join(testDir, t), 'utf8').match(/^package ([\w.]+);/m)?.[1];
    let text = '';
    try {
      text = run(bin('java'), ['-cp', `${classes}${path.delimiter}${testOut}`, `${cls ? `${cls}.` : ''}${t.replace('.java', '')}`]);
    } catch (err) {
      text = String(err.stdout ?? '') + String(err.stderr ?? '');
      failed = true;
    }
    const p = (text.match(/^pass /gm) ?? []).length;
    const f = (text.match(/^FAIL /gm) ?? []).length;
    passed += p;
    wrong += f;
    console.log(`${t.replace('.java', '')}: ${p} passed${f ? `, ${f} FAILED` : ''}`);
    if (f) console.log(text.split('\n').filter((l) => l.startsWith('FAIL')).join('\n'));
  }
  console.log(`rule checks: ${passed} passed, ${wrong} failed`);
}
fs.rmSync(out, { recursive: true, force: true });
process.exit(failed || wrong ? 1 : 0);
