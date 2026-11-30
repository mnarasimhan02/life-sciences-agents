import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const ids = ['NCT02542293','NCT02677896','NCT02142738','NCT02477826','NCT01673867','NCT01642004','NCT02008227','NCT02492568','NCT02296125','NCT02775435'];
const dir = new URL('./snapshots/', import.meta.url);
await mkdir(dir, { recursive: true });
try { await readFile(new URL('./sources.json', import.meta.url)); throw new Error('Snapshots are frozen. Retrieve into a new version directory instead of overwriting this dataset.'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const manifest = [];
for (const id of ids) {
  const url = `https://clinicaltrials.gov/api/v2/studies/${id}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${id}`);
  const raw = await response.text();
  const record = JSON.parse(raw);
  if (record.protocolSection?.identificationModule?.nctId !== id) throw new Error(`Identity mismatch ${id}`);
  await writeFile(new URL(`${id}.json`, dir), raw);
  manifest.push({ identifier: id, url, retrievedAt: new Date().toISOString(), sha256: createHash('sha256').update(raw).digest('hex'), path: `snapshots/${id}.json`, title: record.protocolSection.identificationModule.briefTitle, recordUpdatedAt: record.protocolSection.statusModule?.lastUpdatePostDateStruct?.date ?? null });
}
await writeFile(new URL('./sources.json', import.meta.url), JSON.stringify({ schemaVersion: 1, sources: manifest }, null, 2) + '\n');
console.log(JSON.stringify({ retrieved: manifest.length, identifiers: manifest.map(s=>s.identifier) }));
