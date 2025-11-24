import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

import { processDatasetInChunks, cleanDataset } from './services/geminiService.js';
import type { DatasetInput, ProgressUpdate } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SCRAPED_DIR = process.env.SYNTHARA_BACKEND_SCRAPED_DIR || path.join(__dirname, 'scraped');
const DEFAULT_OUTPUT_DIR = 'C:\\Users\\punee\\OneDrive\\Desktop\\Synthara\\output';
const OUTPUT_DIR = process.env.SYNTHARA_BACKEND_OUTPUT_DIR || DEFAULT_OUTPUT_DIR;

const SCAN_INTERVAL_MS = 5000;

function loadEnvFromLocal(): void {
  if (process.env.OPENROUTER_API_KEY) return;

  const envPath = path.join(__dirname, '.env.local');
  if (!fs.existsSync(envPath)) {
    return;
  }

  const raw = fs.readFileSync(envPath, 'utf8');
  const lines = raw.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;

    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();

    if (!process.env[key]) {
      process.env[key] = value;
    }
  }

  // Set API_KEY as fallback for backwards compatibility
  if (!process.env.API_KEY && process.env.OPENROUTER_API_KEY) {
    process.env.API_KEY = process.env.OPENROUTER_API_KEY;
  }
}

async function ensureDirectories(): Promise<void> {
  await fs.promises.mkdir(SCRAPED_DIR, { recursive: true });
  await fs.promises.mkdir(OUTPUT_DIR, { recursive: true });
}

function buildDatasetInputFromContent(content: string): DatasetInput {
  try {
    const json = JSON.parse(content);

    if (json && typeof json === 'object' && 'metadata' in json) {
      return json as DatasetInput;
    }

    const sources = Array.isArray((json as any)?.sources) ? (json as any).sources : [];

    return {
      metadata: {
        userQuery: (json as any)?.metadata?.userQuery || 'Web scrape job',
        scrapedAt: (json as any)?.metadata?.scrapedAt || new Date().toISOString(),
        totalSources: Array.isArray(sources) ? sources.length : 0,
      },
      sources: Array.isArray(sources) ? sources : [],
      rawInput: !Array.isArray(sources) ? content : undefined,
    };
  } catch {
    return {
      metadata: {
        userQuery: 'Raw scrape text',
        scrapedAt: new Date().toISOString(),
        totalSources: 0,
      },
      sources: [],
      rawInput: content,
    };
  }
}

function buildCsvFromProgress(update: ProgressUpdate): string {
  const headers = update.headers ?? [];
  const rows = update.processedRows ?? [];

  if (headers.length === 0) return '';

  const csvLines = [
    headers.join(','),
    ...rows.map((row) =>
      headers
        .map((h) => `"${String(row[h] ?? '').replace(/"/g, '""')}"`)
        .join(',')
    ),
  ];

  return csvLines.join('\n');
}

async function processScrapedFile(fileName: string, processed: Set<string>): Promise<void> {
  if (processed.has(fileName)) return;

  const fullPath = path.join(SCRAPED_DIR, fileName);

  console.log(`[worker] Detected new scraped JSON: ${fullPath}`);

  const content = await fs.promises.readFile(fullPath, 'utf8');
  const datasetInput = buildDatasetInputFromContent(content);

  let lastUpdate: ProgressUpdate | null = null;

  await processDatasetInChunks(datasetInput, (update) => {
    lastUpdate = update;

    const percentage = update.totalChunks
      ? Math.round((update.currentChunk / update.totalChunks) * 100)
      : 0;

    console.log(
      `[worker] ${fileName}: ${update.status} (${update.currentChunk}/${update.totalChunks}, ${percentage}%)`
    );
  });

  if (!lastUpdate) {
    console.warn(`[worker] No progress updates for ${fileName}, skipping CSV write.`);
    processed.add(fileName);
    return;
  }

  // Debug logging
  console.log(`[worker] Building CSV - Headers: ${lastUpdate.headers?.length || 0}, Rows: ${lastUpdate.processedRows?.length || 0}`);

  let csvContent = buildCsvFromProgress(lastUpdate);

  if (!csvContent) {
    console.warn(`[worker] Empty CSV for ${fileName}, nothing to write.`);
    console.warn(`[worker] Debug - Headers present: ${!!lastUpdate.headers}, Headers length: ${lastUpdate.headers?.length}`);
    processed.add(fileName);
    return;
  }

  // Skip smart cleaning - use analyzed data directly
  console.log(`[worker] Skipping cleaning, using analyzed CSV directly`);

  const baseName = fileName
    .replace(/^scraped-data/i, 'dataset')
    .replace(/\.json$/i, '') || fileName.replace(/\.json$/i, '');

  const outputFileName = `${baseName}.csv`;
  const outputPath = path.join(OUTPUT_DIR, outputFileName);

  await fs.promises.mkdir(OUTPUT_DIR, { recursive: true });
  await fs.promises.writeFile(outputPath, csvContent, 'utf8');

  console.log(`[worker] Wrote CSV to: ${outputPath}`);

  processed.add(fileName);
}

async function scanAndProcess(processed: Set<string>): Promise<void> {
  console.log('[worker] Scan tick: checking for scraped-data-*.json files...');

  const entries = await fs.promises.readdir(SCRAPED_DIR, { withFileTypes: true });

  const jsonFiles = entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => name.startsWith('scraped-data-') && name.endsWith('.json'))
    .sort();

  const newFiles = jsonFiles.filter((name) => !processed.has(name));

  if (jsonFiles.length === 0) {
    console.log('[worker] Scan result: no scraped JSON files found yet.');
  } else if (newFiles.length === 0) {
    console.log(
      `[worker] Scan result: ${jsonFiles.length} file(s) present, 0 new to process.`
    );
  } else {
    console.log(
      `[worker] Scan result: ${jsonFiles.length} file(s) present, ${newFiles.length} new to process.`
    );
  }

  for (const fileName of newFiles) {
    // eslint-disable-next-line no-await-in-loop
    await processScrapedFile(fileName, processed);
  }
}

async function main(): Promise<void> {
  loadEnvFromLocal();

  if (!process.env.OPENROUTER_API_KEY && !process.env.API_KEY) {
    console.error(
      '[worker] Missing OPENROUTER_API_KEY. Set OPENROUTER_API_KEY environment variable or ensure .env.local contains it.'
    );
    process.exit(1);
  }

  await ensureDirectories();

  console.log('[worker] Synthara backend worker started.');
  console.log(`[worker] SCRAPED_DIR: ${SCRAPED_DIR}`);
  console.log(`[worker] OUTPUT_DIR: ${OUTPUT_DIR}`);

  const processed = new Set<string>();

  await scanAndProcess(processed);

  setInterval(() => {
    scanAndProcess(processed).catch((err) => {
      console.error('[worker] Error during scan:', err);
    });
  }, SCAN_INTERVAL_MS);
}

main().catch((err) => {
  console.error('[worker] Fatal error:', err);
  process.exit(1);
});
