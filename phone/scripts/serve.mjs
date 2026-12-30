// The server for the walks: the backend's app from this folder's code, beside the dev backend and on the same dev
// database, with nothing that runs by itself (no background jobs, no email) and no way to reach a paid model (its key
// is a dummy; the test accounts' chat runs on the scripted model). The dev backend on 8002 is left as it is.
// Run: node scripts/serve.mjs        (port 8012; Ctrl+C or killing it ends it)
//      then Metro on it: node scripts/serve.mjs metro    (port 5173)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { FRESH, SEEDED } from './lib.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const PORT = '8012';

if (process.argv[2] === 'metro') {
  // The browser view talks to this server; a note opens in the web app's own dev server.
  spawn(process.execPath, [path.join(ROOT, 'phone', 'node_modules', 'expo', 'bin', 'cli'), 'start', '--port', '5173', '--offline'], {
    cwd: path.join(ROOT, 'phone'),
    stdio: 'inherit',
    env: { ...process.env, EXPO_PUBLIC_API_URL: `http://localhost:${PORT}`, EXPO_PUBLIC_WEB_URL: 'http://localhost:3005', EXPO_NO_TELEMETRY: '1' },
  });
} else {
  const code = `require('dotenv/config'); require('./src/app').default.listen(${PORT}, () => console.log('the walks\\' server is on ${PORT}'));`;
  spawn(process.execPath, ['-r', 'ts-node/register/transpile-only', '-e', code], {
    cwd: path.join(ROOT, 'backend'),
    stdio: 'inherit',
    env: { ...process.env, PORT, ASSISTANT_FAKE: `${SEEDED.email},${FRESH.email}`, CLAUDE_API_KEY: 'no-real-key', EMAIL_DELIVERY: 'off', NODE_ENV: 'development' },
  });
}
