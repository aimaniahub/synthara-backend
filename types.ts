export interface Source {
  id: number;
  url: string;
  title: string;
  content: string;
}

export interface DatasetInput {
  metadata: {
    userQuery: string;
    scrapedAt: string;
    totalSources: number;
    [key: string]: any;
  };
  sources: Source[];
  rawInput?: string;
}

export interface DatasetResult {
  csv: string;
  parsedData: Record<string, string>[];
  headers: string[];
  timestamp: number;
  query: string;
}

export interface ProgressUpdate {
  processedRows: Record<string, string>[];
  newRowsCount: number;
  totalRows: number;
  currentChunk: number;
  totalChunks: number;
  status: string;
  headers?: string[];
  estimatedTimeRemaining?: number; // in seconds
  dataQualityMetrics?: {
    coverage: number; // 0-100, percentage of content analyzed
    uniqueness: number; // 0-100, percentage of unique rows
    completeness: number; // 0-100, average field fill rate
    duplicatesRemoved?: number;
  };
  processingStrategy?: 'adaptive' | 'fixed';
  chunkOverlap?: number; // percentage of overlap between chunks
}

export interface LogEntry {
  id: string;
  timestamp: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error' | 'network';
}

export interface WebhookPayload {
  event: 'job_start' | 'progress' | 'job_complete' | 'error' | 'data_cleaned';
  jobId: string;
  timestamp: number;
  status: string;
  data?: {
    rows?: Record<string, string>[];
    csv?: string;
    headers?: string[];
    logs?: string;
    progress?: {
      current: number;
      total: number;
    }
  };
  error?: string;
}
