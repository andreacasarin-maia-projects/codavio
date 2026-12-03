import { readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

export async function load(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

export async function save(path, doc) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(doc)}\n`, 'utf8');
  await rename(temporary, path);
}
