import React, { useState, useEffect, useCallback } from 'react';
import { Header } from './components/Header';
import { QueryInput } from './components/QueryInput';
import { DatasetTable } from './components/DatasetTable';
import { ServerConsole } from './components/ServerConsole';
import { processDatasetInChunks, cleanDataset } from './services/geminiService';
import { DatasetResult, DatasetInput, ProgressUpdate, LogEntry, WebhookPayload } from './types';
import { AlertCircleIcon } from './components/Icons';

const generateId = () => Math.random().toString(36).substring(2, 9);

const App: React.FC = () => {
  const [result, setResult] = useState<DatasetResult | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isCleaning, setIsCleaning] = useState(false);
  const [jobId, setJobId] = useState<string>('');
  
  // Config State
  const [webhookUrl, setWebhookUrl] = useState('http://localhost:3000/api/hooks/synthara');
  const [autoStream, setAutoStream] = useState(true);

  // Console Logs
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const addLog = useCallback((message: string, type: LogEntry['type'] = 'info') => {
    setLogs(prev => [...prev, {
      id: generateId(),
      timestamp: new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '.' + new Date().getMilliseconds().toString().padStart(3, '0'),
      message,
      type
    }]);
  }, []);

  // Helper to send data to localhost
  const sendWebhook = async (payload: WebhookPayload) => {
    if (!autoStream || !webhookUrl) return;

    try {
        addLog(`Sending webhook event: ${payload.event}...`, 'network');
        const res = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (res.ok) {
            addLog(`Webhook delivered (${res.status})`, 'success');
        } else {
            addLog(`Webhook failed: ${res.status} ${res.statusText}`, 'warning');
        }
    } catch (err: any) {
        addLog(`Webhook error: ${err.message}. (Is localhost running?)`, 'error');
    }
  };

  const handleGenerate = async (data: DatasetInput) => {
    const newJobId = generateId();
    setJobId(newJobId);
    setIsGenerating(true);
    setResult(null);
    setLogs([]); // Clear logs on new run
    
    addLog(`Initializing Job ${newJobId}`, 'info');
    addLog(`Source: ${data.metadata?.userQuery || 'Unknown Query'}`, 'info');
    
    await sendWebhook({
        event: 'job_start',
        jobId: newJobId,
        timestamp: Date.now(),
        status: 'started'
    });

    const initialResult: DatasetResult = {
      csv: '',
      parsedData: [],
      headers: [],
      timestamp: Date.now(),
      query: data.metadata?.userQuery || 'Extraction'
    };
    setResult(initialResult);

    try {
      await processDatasetInChunks(data, async (update: ProgressUpdate) => {
        // Update UI
        setResult(prev => {
          if (!prev) return prev;
          const csvContent = [
             update.headers?.join(',') || '',
             ...update.processedRows.map(row => 
               (update.headers || []).map(h => `"${(row[h] || '').replace(/"/g, '""')}"`).join(',')
             )
          ].join('\n');

          return {
            ...prev,
            parsedData: update.processedRows,
            headers: update.headers || prev.headers,
            csv: csvContent
          };
        });

        // Log Progress
        addLog(update.status, 'info');

        // Send Webhook on every chunk success
        if (update.newRowsCount > 0) {
            await sendWebhook({
                event: 'progress',
                jobId: newJobId,
                timestamp: Date.now(),
                status: 'processing',
                data: {
                    rows: update.processedRows.slice(-update.newRowsCount), // Send only new rows or all? Let's send full snapshot for safety or just new
                    progress: { current: update.currentChunk, total: update.totalChunks },
                    logs: update.status
                }
            });
        }
      });

      addLog('Processing completed successfully', 'success');
      
      // We need the final state to send completion
      // Since state updates are async, we might not have the absolute latest 'result' variable here
      // But processDatasetInChunks finishes strictly after updates. 
      // We will just signal completion.
      await sendWebhook({
          event: 'job_complete',
          jobId: newJobId,
          timestamp: Date.now(),
          status: 'completed'
      });

    } catch (err: any) {
      addLog(`Job Error: ${err.message}`, 'error');
      await sendWebhook({
          event: 'error',
          jobId: newJobId,
          timestamp: Date.now(),
          status: 'failed',
          error: err.message
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCleanData = async () => {
    if (!result || !result.csv) return;
    
    setIsCleaning(true);
    addLog('Starting smart data enrichment...', 'info');
    
    try {
      const cleaned = await cleanDataset(result.csv);
      addLog(`Enrichment complete. ${cleaned.parsedData.length} rows cleaned.`, 'success');
      
      setResult(prev => {
        if (!prev) return null;
        return {
          ...prev,
          csv: cleaned.csv,
          parsedData: cleaned.parsedData,
          headers: cleaned.headers.length > 0 ? cleaned.headers : prev.headers
        };
      });

      await sendWebhook({
          event: 'data_cleaned',
          jobId,
          timestamp: Date.now(),
          status: 'cleaned',
          data: {
              csv: cleaned.csv,
              rows: cleaned.parsedData
          }
      });

    } catch (err: any) {
      addLog(`Cleaning failed: ${err.message}`, 'error');
    } finally {
      setIsCleaning(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-black text-dark-text font-sans selection:bg-brand-500/30">
      <Header />
      
      <main className="flex-grow p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 max-h-[calc(100vh-3rem)]">
        
        {/* Left Panel: Config & Logs */}
        <div className="lg:col-span-4 flex flex-col gap-4 h-full overflow-hidden">
            <div className="space-y-2 bg-dark-card border border-dark-border p-4 rounded-lg">
                 <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-brand-400 uppercase tracking-wider">Node Configuration</h3>
                    <div className="flex items-center space-x-2">
                        <span className="text-[10px] uppercase text-dark-muted">Stream Output</span>
                        <div 
                            className={`w-8 h-4 rounded-full p-0.5 cursor-pointer transition-colors ${autoStream ? 'bg-brand-600' : 'bg-dark-border'}`}
                            onClick={() => setAutoStream(!autoStream)}
                        >
                            <div className={`w-3 h-3 bg-white rounded-full shadow-sm transition-transform ${autoStream ? 'translate-x-4' : 'translate-x-0'}`}></div>
                        </div>
                    </div>
                 </div>
                 
                 <div className="space-y-1">
                    <label className="text-[10px] text-dark-muted uppercase">Target Webhook URL (Localhost)</label>
                    <input 
                        type="text" 
                        value={webhookUrl}
                        onChange={(e) => setWebhookUrl(e.target.value)}
                        className="w-full bg-black border border-dark-border rounded px-2 py-1 text-xs font-mono text-brand-200 focus:border-brand-500 outline-none"
                    />
                 </div>
            </div>

            <QueryInput onGenerate={handleGenerate} isGenerating={isGenerating} />
            
            <div className="flex-1 min-h-[300px]">
                <ServerConsole logs={logs} />
            </div>
        </div>

        {/* Right Panel: Live Data View */}
        <div className="lg:col-span-8 flex flex-col h-full overflow-hidden bg-dark-card/50 border border-dark-border rounded-lg">
            <div className="p-3 border-b border-dark-border flex justify-between items-center bg-dark-card">
                <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-dark-muted uppercase">Live Data Preview</span>
                    {isGenerating && <span className="text-[10px] bg-brand-900 text-brand-400 px-2 rounded animate-pulse">RECEIVING</span>}
                </div>
                <div className="text-xs font-mono text-dark-muted">
                    {result?.parsedData.length || 0} records
                </div>
            </div>
            <div className="flex-1 overflow-hidden p-2">
                 {result && (result.parsedData.length > 0 || isGenerating) ? (
                    <DatasetTable 
                        result={result} 
                        isProcessing={isGenerating}
                        isCleaning={isCleaning}
                        onClean={handleCleanData}
                    />
                 ) : (
                    <div className="h-full flex flex-col items-center justify-center text-dark-muted opacity-50">
                        <AlertCircleIcon className="w-8 h-8 mb-2" />
                        <span className="text-sm font-mono">NO DATA LOADED</span>
                    </div>
                 )}
            </div>
        </div>

      </main>
    </div>
  );
};

export default App;
