// Vitest global setup: starts the Firestore emulator for the store contract
// and stops it afterwards. Needs Java 11 or later. The jar is Google's own,
// pinned by checksum and kept where firebase-tools keeps it (first run
// downloads 64 MB). Set FIRESTORE_EMULATOR_HOST to use one already running.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';

// 1.19.8 is the last version that runs on Java 11.
const JAR = 'cloud-firestore-emulator-v1.19.8.jar';
const SHA256 = '9d43599ed6151199e8d604dc87fac51218e49e5f3a48519b1ae560bbe5e3382d';
const URL = `https://storage.googleapis.com/firebase-preview-drop/emulator/${JAR}`;
const START_TIMEOUT_MS = 30_000;

async function jarPath(): Promise<string> {
  const dir = join(homedir(), '.cache', 'firebase', 'emulators');
  const file = join(dir, JAR);
  if (existsSync(file)) return file;
  console.log('[firestore] downloading the emulator (64 MB, first run only)');
  const res = await fetch(URL);
  if (!res.ok) throw new Error(`Firestore emulator download failed: ${res.status}`);
  const jar = Buffer.from(await res.arrayBuffer());
  if (createHash('sha256').update(jar).digest('hex') !== SHA256) {
    throw new Error('Firestore emulator download has the wrong checksum');
  }
  await mkdir(dir, { recursive: true });
  // Written aside and renamed, so a cancelled run can't leave half a jar.
  const partial = `${file}.${process.pid}`;
  await writeFile(partial, jar);
  await rename(partial, file);
  return file;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
}

export default async function setup(): Promise<(() => void) | undefined> {
  if (process.env.FIRESTORE_EMULATOR_HOST) return undefined;
  const jar = await jarPath();
  const host = `127.0.0.1:${await freePort()}`;
  const [name, port] = host.split(':') as [string, string];
  const java = spawn('java', ['-jar', jar, '--host', name, '--port', port], { stdio: ['ignore', 'pipe', 'pipe'] });

  let output = '';
  let failed: string | null = null;
  const keep = (d: Buffer) => { output = (output + d).slice(-4_000); };
  java.stdout.on('data', keep);
  java.stderr.on('data', keep);
  java.once('error', (err) => { failed = `could not run java (${err.message}); the store tests need Java 11 or later`; });
  java.once('exit', (code) => { failed ??= `the Firestore emulator exited (${code})\n${output}`; });

  const deadline = Date.now() + START_TIMEOUT_MS;
  for (;;) {
    if (failed) throw new Error(failed);
    if (await fetch(`http://${host}/`).then((r) => r.ok, () => false)) break;
    if (Date.now() > deadline) {
      java.kill();
      throw new Error(`the Firestore emulator did not start in ${START_TIMEOUT_MS / 1000} s\n${output}`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  process.env.FIRESTORE_EMULATOR_HOST = host; // inherited by the test workers
  return () => { java.kill(); };
}
