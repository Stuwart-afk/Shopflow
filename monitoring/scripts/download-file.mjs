import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const [url, destination] = process.argv.slice(2);
if (!url || !destination) {
  console.error('Usage: node download-file.mjs <url> <destination>');
  process.exit(2);
}

const response = await fetch(url, { redirect: 'follow' });
if (!response.ok || !response.body) {
  throw new Error(`Download failed with HTTP ${response.status}: ${url}`);
}

await mkdir(dirname(destination), { recursive: true });
await pipeline(
  Readable.fromWeb(response.body),
  createWriteStream(destination, { flags: 'w' }),
);
console.log(`Downloaded ${response.headers.get('content-length') ?? 'unknown'} bytes to ${destination}`);
