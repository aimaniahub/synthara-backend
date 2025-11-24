import type { DatasetInput, DatasetResult, ProgressUpdate } from '../types';
import { INITIAL_CHUNK_PROMPT, SUBSEQUENT_CHUNK_PROMPT } from '../constants';

/**
 * Get OpenRouter API key from environment
 */
function getOpenRouterApiKey(): string {
  const API_KEY = process.env.OPENROUTER_API_KEY || process.env.API_KEY || '';
  if (!API_KEY) {
    throw new Error('No OPENROUTER_API_KEY found. Set OPENROUTER_API_KEY environment variable.');
  }
  return API_KEY;
}

/**
 * Call OpenRouter API with Grok model
 */
async function callOpenRouter(prompt: string): Promise<string> {
  const apiKey = getOpenRouterApiKey();

  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://synthara.ai',
      'X-Title': 'Synthara Data Extraction'
    },
    body: JSON.stringify({
      model: 'x-ai/grok-4.1-fast:free',
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.3
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenRouter API error: ${response.status} ${response.statusText} - ${errorText}`);
  }

  const data = await response.json();
  return data.choices[0]?.message?.content || '';
}

/**
 * Split content into chunks for processing
 */
function splitIntoChunks(content: string, chunkSize: number = 15000): string[] {
  const chunks: string[] = [];
  let currentChunk = '';

  const lines = content.split('\n');

  for (const line of lines) {
    if (currentChunk.length + line.length > chunkSize && currentChunk.length > 0) {
      chunks.push(currentChunk);
      currentChunk = '';
    }
    currentChunk += line + '\n';
  }

  if (currentChunk.trim()) {
    chunks.push(currentChunk);
  }

  return chunks.length > 0 ? chunks : [content];
}

/**
 * Parse CSV string into array of objects
 */
function parseCsv(csv: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = csv.trim().split('\n').filter(line => !line.startsWith('##'));

  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;

    const values: string[] = [];
    let currentValue = '';
    let insideQuotes = false;

    for (let j = 0; j < line.length; j++) {
      const char = line[j];

      if (char === '"') {
        if (insideQuotes && line[j + 1] === '"') {
          currentValue += '"';
          j++;
        } else {
          insideQuotes = !insideQuotes;
        }
      } else if (char === ',' && !insideQuotes) {
        values.push(currentValue.trim());
        currentValue = '';
      } else {
        currentValue += char;
      }
    }
    values.push(currentValue.trim());

    const row: Record<string, string> = {};
    headers.forEach((header, idx) => {
      row[header] = values[idx] || '';
    });
    rows.push(row);
  }

  return { headers, rows };
}

/**
 * Remove duplicate rows based on all fields
 */
function deduplicateRows(rows: Record<string, string>[]): Record<string, string>[] {
  const seen = new Set<string>();
  const unique: Record<string, string>[] = [];

  for (const row of rows) {
    const key = JSON.stringify(row);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(row);
    }
  }

  return unique;
}

/**
 * Process dataset in chunks using Gemini API
 */
export async function processDatasetInChunks(
  input: DatasetInput,
  onProgress: (update: ProgressUpdate) => void | Promise<void>
): Promise<void> {
  // Prepare content from sources
  let fullContent = '';

  if (input.sources && input.sources.length > 0) {
    fullContent = input.sources
      .map((source, idx) => {
        return `\n=== SOURCE ${idx + 1}: ${source.title || source.url} ===\nURL: ${source.url}\n${source.content}\n`;
      })
      .join('\n');
  } else if (input.rawInput) {
    fullContent = input.rawInput;
  } else {
    throw new Error('No content to process');
  }

  const chunks = splitIntoChunks(fullContent);
  console.log(`📦 Split into ${chunks.length} chunks`);

  let allRows: Record<string, string>[] = [];
  let headers: string[] = [];
  let contextSummary = '';

  for (let i = 0; i < chunks.length; i++) {
    const chunkIndex = i + 1;
    const chunk = chunks[i];

    let prompt: string;

    if (i === 0) {
      // First chunk - establish schema
      prompt = INITIAL_CHUNK_PROMPT + `\n\nUser Query: ${input.metadata.userQuery}\n\nContent:\n${chunk}`;
    } else {
      // Subsequent chunks - maintain consistency
      prompt = SUBSEQUENT_CHUNK_PROMPT
        .replace(/\{\{HEADERS\}\}/g, headers.join(', '))
        .replace(/\{\{FIELD_COUNT\}\}/g, headers.length.toString())
        .replace(/\{\{CONTEXT_SUMMARY\}\}/g, contextSummary);

      prompt += `\n\nUser Query: ${input.metadata.userQuery}\n\nContent:\n${chunk}`;
    }

    await onProgress({
      processedRows: allRows,
      newRowsCount: 0,
      totalRows: allRows.length,
      currentChunk: chunkIndex,
      totalChunks: chunks.length,
      status: `Analyzing chunk ${chunkIndex}/${chunks.length}...`,
      headers
    });

    try {
      console.log(`🤖 Calling OpenRouter (Grok) for chunk ${chunkIndex}...`);
      const text = await callOpenRouter(prompt);

      // Extract CSV from response (remove markdown code blocks if present)
      let csvText = text.trim();
      if (csvText.startsWith('```')) {
        csvText = csvText.replace(/^```(?:csv)?\n?/, '').replace(/\n?```$/, '');
      }

      // Extract context if present
      const contextMatch = csvText.match(/##CONTEXT##(.+)$/s);
      if (contextMatch) {
        contextSummary = contextMatch[1].trim();
        csvText = csvText.replace(/##CONTEXT##.+$/s, '').trim();
      }

      if (!csvText) {
        console.warn(`Chunk ${chunkIndex} returned empty response`);
        continue;
      }

      const parsed = parseCsv(csvText);

      if (i === 0) {
        // First chunk establishes headers
        headers = parsed.headers;
        allRows = parsed.rows;
      } else {
        // Subsequent chunks add rows
        allRows = [...allRows, ...parsed.rows];
      }

      // Deduplicate after each chunk
      const beforeDedup = allRows.length;
      allRows = deduplicateRows(allRows);
      const afterDedup = allRows.length;

      const newRowsCount = i === 0 ? afterDedup : (afterDedup - (beforeDedup - parsed.rows.length));

      await onProgress({
        processedRows: allRows,
        newRowsCount,
        totalRows: allRows.length,
        currentChunk: chunkIndex,
        totalChunks: chunks.length,
        status: `Extracted ${newRowsCount} new rows`,
        headers
      });

    } catch (error: any) {
      console.error(`Error processing chunk ${chunkIndex}:`, error);
      await onProgress({
        processedRows: allRows,
        newRowsCount: 0,
        totalRows: allRows.length,
        currentChunk: chunkIndex,
        totalChunks: chunks.length,
        status: `Error in chunk ${chunkIndex}: ${error.message}`,
        headers
      });
    }
  }

  // Final update
  await onProgress({
    processedRows: allRows,
    newRowsCount: 0,
    totalRows: allRows.length,
    currentChunk: chunks.length,
    totalChunks: chunks.length,
    status: 'Completed',
    headers
  });
}

/**
 * Clean and enrich dataset using OpenRouter API
 */
export async function cleanDataset(csvContent: string): Promise<DatasetResult> {
  console.log('[Smart Cleaning] Starting data enrichment/cleaning with OpenRouter...');

  const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || '';

  if (!OPENROUTER_API_KEY) {
    console.warn('[Smart Cleaning] No OPENROUTER_API_KEY found, skipping enrichment');
    const parsed = parseCsv(csvContent);
    return {
      csv: csvContent,
      parsedData: parsed.rows,
      headers: parsed.headers,
      timestamp: Date.now(),
      query: 'Data Cleaning'
    };
  }

  const cleaningPrompt = `You are a DATA CLEANING AND ENRICHMENT EXPERT.

Your task: Clean, standardize, and enrich the following CSV dataset.

CLEANING OPERATIONS:
1. Remove exact duplicate rows
2. Standardize date formats to ISO 8601 (YYYY-MM-DD)
3. Standardize number formats (remove currency symbols, commas)
4. Fix inconsistent capitalization
5. Remove leading/trailing whitespace
6. Fill missing values where context allows
7. Validate and fix data types
8. Standardize categorical values (e.g., "Yes"/"yes"/"Y" → "yes")

ENRICHMENT OPERATIONS:
1. Add derived fields if valuable (e.g., domain from URL)
2. Categorize or tag entries if patterns are evident
3. Extract additional metadata from existing fields

OUTPUT:
Return ONLY the cleaned CSV with the same structure (same headers, same order).
NO explanations, NO markdown code blocks, ONLY raw CSV.

INPUT CSV:
${csvContent}`;

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://synthara.ai',
        'X-Title': 'Synthara Data Cleaning'
      },
      body: JSON.stringify({
        model: 'x-ai/grok-4.1-fast:free',
        messages: [
          {
            role: 'user',
            content: cleaningPrompt
          }
        ],
        temperature: 0.3
      })
    });

    if (!response.ok) {
      throw new Error(`OpenRouter API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    let cleanedCsv = data.choices[0]?.message?.content || '';

    // Remove markdown code blocks if present
    if (cleanedCsv.startsWith('```')) {
      cleanedCsv = cleanedCsv.replace(/^```(?:csv)?\n?/, '').replace(/\n?```$/, '');
    }

    cleanedCsv = cleanedCsv.trim();

    if (!cleanedCsv) {
      console.warn('[Smart Cleaning] Empty response from OpenRouter, using original');
      const parsed = parseCsv(csvContent);
      return {
        csv: csvContent,
        parsedData: parsed.rows,
        headers: parsed.headers,
        timestamp: Date.now(),
        query: 'Data Cleaning'
      };
    }

    const parsed = parseCsv(cleanedCsv);

    console.log(`[Smart Cleaning] Successfully cleaned ${parsed.rows.length} rows`);

    return {
      csv: cleanedCsv,
      parsedData: parsed.rows,
      headers: parsed.headers,
      timestamp: Date.now(),
      query: 'Data Cleaning'
    };

  } catch (error: any) {
    console.error('[Smart Cleaning] Error:', error);
    const parsed = parseCsv(csvContent);
    return {
      csv: csvContent,
      parsedData: parsed.rows,
      headers: parsed.headers,
      timestamp: Date.now(),
      query: 'Data Cleaning'
    };
  }
}
