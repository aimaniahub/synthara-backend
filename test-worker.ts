import { processDatasetInChunks } from './services/geminiService.js';

// Load env
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envPath = path.join(__dirname, '.env.local');
if (fs.existsSync(envPath)) {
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
    if (!process.env.API_KEY && process.env.GEMINI_API_KEY) {
        process.env.API_KEY = process.env.GEMINI_API_KEY;
    }
}

console.log('API_KEY loaded:', !!process.env.API_KEY);

const testData = {
    metadata: {
        userQuery: 'Test extraction',
        scrapedAt: new Date().toISOString(),
        totalSources: 1
    },
    sources: [{
        id: 1,
        url: 'https://example.com',
        title: 'Test',
        content: 'Product A costs $10. Product B costs $20.'
    }]
};

console.log('Starting test...');

processDatasetInChunks(testData, async (update) => {
    console.log('Progress:', update.status);
}).then(() => {
    console.log('Test completed successfully!');
}).catch((err) => {
    console.error('Test failed:', err);
    process.exit(1);
});
