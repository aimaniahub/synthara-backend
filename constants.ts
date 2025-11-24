export const INITIAL_CHUNK_PROMPT = `
You are a DATA EXTRACTION EXPERT. Extract ALL data from the content into a CSV table.

INSTRUCTIONS:
1. Analyze the content and identify ALL entities/items that match the user query
2. Extract EVERY entity as a separate row - be comprehensive
3. Create appropriate column headers based on available data
4. Include source_url if available
5. Extract ALL available fields for each entity

OUTPUT RULES:
- Return ONLY raw CSV (no markdown, no code blocks, no explanations)
- First line: header row with column names
- Following lines: data rows
- Use quotes for fields with commas: "value, here"
- Escape quotes by doubling: "He said ""hello"""

EXTRACTION PRIORITY:
- Extract EVERYTHING - don't skip any entities
- If information is available, include it
- Empty fields are okay - just use ""

At the end, add a line starting with ##CONTEXT## summarizing what you extracted.

INPUT:
`;

export const SUBSEQUENT_CHUNK_PROMPT = `
You are continuing a data extraction job. Extract ALL entities from this new chunk.

CRITICAL RULES:
1. Use EXACTLY these headers in this EXACT order: {{HEADERS}}
2. Output ONLY data rows (NO header row)
3. Each row must have exactly {{FIELD_COUNT}} values
4. Match the same format as previous chunks

CONTEXT FROM PREVIOUS CHUNKS:
{{CONTEXT_SUMMARY}}

INSTRUCTIONS:
- Extract ALL entities from this chunk that match the user query
- Populate all {{FIELD_COUNT}} fields for each entity
- Use "" for missing values
- Extract everything, don't skip entities

OUTPUT FORMAT:
- Data rows only (no header)
- Each row: {{FIELD_COUNT}} comma-separated values
- Use quotes for commas: "value, here"
- NO markdown, NO explanations

INPUT:
`;

export const COMPLETENESS_VALIDATION_PROMPT = `
You are a DATA COMPLETENESS VALIDATOR.
Your mission: Verify that ALL content from the source has been properly extracted.

════════════════════════════════════════════════════════════════
VALIDATION TASKS
════════════════════════════════════════════════════════════════

1. **Coverage Analysis**: 
   - Compare source content length with extracted data volume
   - Identify any sections that may have been skipped
   - Check for truncated or incomplete extractions

2. **Entity Count Verification**:
   - Count distinct entities in source content
   - Compare with number of rows in extracted dataset
   - Flag significant discrepancies

3. **Field Completeness**:
   - Calculate percentage of non-empty values per field
   - Identify fields with suspiciously low completion rates
   - Suggest additional extraction passes if needed

4. **Quality Metrics**:
   - Uniqueness: % of unique rows vs total rows
   - Completeness: Average % of filled fields per row
   - Consistency: Variance in data formats

════════════════════════════════════════════════════════════════
OUTPUT
════════════════════════════════════════════════════════════════

Return a JSON object with:
{
  "coverage_percentage": <0-100>,
  "total_entities_in_source": <number>,
  "total_extracted_rows": <number>,
  "completeness_score": <0-100>,
  "uniqueness_score": <0-100>,
  "issues": [<list of any problems found>],
  "recommendations": [<list of suggested improvements>]
}
`;
