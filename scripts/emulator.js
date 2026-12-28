// Starts the Realtime Database emulator and runs a command against it, without `firebase emulators:exec` (#278): in a
// cloud session firebase-tools reaches the emulator it started through the sandbox's proxy, which blocks it, so this
// starts the emulator's jar itself on 127.0.0.1:9000. Used by scripts/rules-direct.js and scripts/sync-test.js.
// Needs Java 11+. The jar is downloaded once by firebase-tools, into ~/.cache/firebase/emulators/.
import { execSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';

const HOST = '127.0.0.1';
const PORT = 9000;
const DIR = join(homedir(), '.cache', 'firebase', 'emulators');

// The same firebase-tools version as `npm run test:rules`, so both use the same emulator
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const tools = pkg.scripts['test:rules'].match(/firebase-tools@[\d.]+/)[0];

/* The newest database emulator jar in the cache, or undefined. */
function findJar() {
  if (!existsSync(DIR)) return undefined;
  const jars = readdirSync(DIR).filter((f) => /^firebase-database-emulator-v[\d.]+\.jar$/.test(f));
  const version = (f) =>
    f
      .match(/v([\d.]+)\.jar$/)[1]
      .split('.')
      .map(Number);
  jars.sort((a, b) => {
    const [x, y] = [version(a), version(b)];
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return x[i] - y[i];
    return 0;
  });
  return jars.length ? join(DIR, jars.at(-1)) : undefined;
}

/* Resolves once something listens on the port; a plain socket, so no proxy is involved. */
function waitForPort(timeout = 30000) {
  const end = Date.now() + timeout;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = connect(PORT, HOST);
      socket.once('connect', () => {
        socket.end();
        resolve();
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() > end) reject(new Error(`The emulator didn't start on ${HOST}:${PORT}`));
        else setTimeout(attempt, 250);
      });
    };
    attempt();
  });
}

/* Runs a command (through the shell, so npx also starts on Windows) against a freshly started database emulator, and
   resolves with its exit code. env: extra environment variables for it. */
export async function withDatabase(command, env = {}) {
  let jar = findJar();
  if (!jar) {
    console.log(`Downloading the database emulator with ${tools}…`);
    execSync(`npx --yes ${tools} setup:emulators:database`, { stdio: 'inherit' });
    jar = findJar();
    if (!jar) throw new Error(`No database emulator jar in ${DIR}`);
  }

  console.log(`Starting ${jar}`);
  const emulator = spawn('java', ['-jar', jar, '--host', HOST, '--port', String(PORT)], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  emulator.once('error', (e) => {
    console.error(`Couldn't start Java (${e.message}): the emulator needs Java 11 or newer`);
    process.exit(1);
  });

  try {
    await waitForPort();
    // NO_PROXY keeps requests to the emulator away from a proxy set in the environment
    const noProxy = [process.env.NO_PROXY, process.env.no_proxy, HOST, 'localhost'].filter(Boolean).join(',');
    const child = spawn(command, {
      stdio: 'inherit',
      env: {
        ...process.env,
        FIREBASE_DATABASE_EMULATOR_HOST: `${HOST}:${PORT}`,
        NO_PROXY: noProxy,
        no_proxy: noProxy,
        ...env,
      },
      shell: true,
    });
    return await new Promise((resolve) => child.once('exit', (c) => resolve(c ?? 1)));
  } catch (e) {
    console.error(e.message);
    return 1;
  } finally {
    emulator.kill();
  }
}
