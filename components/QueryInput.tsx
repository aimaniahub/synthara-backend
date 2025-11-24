import React, { useState, useRef } from 'react';
import { UploadIcon, FileJsonIcon, LoaderIcon, AlertCircleIcon, SparklesIcon } from './Icons';
import { DatasetInput } from '../types';

interface Props {
  onGenerate: (data: DatasetInput) => void;
  isGenerating: boolean;
}

export const QueryInput: React.FC<Props> = ({ onGenerate, isGenerating }) => {
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fetchUrl, setFetchUrl] = useState('http://localhost:3000/api/job/latest');
  const [inputMode, setInputMode] = useState<'file' | 'url'>('url');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    setFileName(file.name);
    processFile(file);
  };

  const processFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      try {
        const json = JSON.parse(text);
        if (json.metadata) {
          onGenerate(json as DatasetInput);
        } else {
            // Try to wrap it
            onGenerate({
                metadata: { userQuery: "Raw File Input", scrapedAt: new Date().toISOString(), totalSources: 1 },
                sources: [],
                rawInput: text
            });
        }
      } catch (err) {
        onGenerate({
          metadata: { userQuery: "Raw/Malformed File", scrapedAt: new Date().toISOString(), totalSources: 0 },
          sources: [],
          rawInput: text
        });
      }
    };
    reader.readAsText(file);
  };

  const handleFetchJob = async () => {
      try {
          const res = await fetch(fetchUrl);
          if (!res.ok) throw new Error(`Status: ${res.status}`);
          const json = await res.json();
          onGenerate(json as DatasetInput);
      } catch (e: any) {
          alert(`Failed to fetch job: ${e.message}. Ensure CORS is enabled on localhost.`);
      }
  };

  return (
    <div className="w-full bg-dark-card border border-dark-border rounded-lg p-4 space-y-4">
        <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold text-dark-muted uppercase tracking-wider">Input Source</h3>
            <div className="flex bg-black rounded p-0.5 border border-dark-border">
                <button 
                    onClick={() => setInputMode('url')}
                    className={`px-3 py-1 text-xs rounded font-mono transition-colors ${inputMode === 'url' ? 'bg-brand-900 text-brand-400' : 'text-dark-muted hover:text-white'}`}
                >
                    FETCH URL
                </button>
                <button 
                     onClick={() => setInputMode('file')}
                    className={`px-3 py-1 text-xs rounded font-mono transition-colors ${inputMode === 'file' ? 'bg-brand-900 text-brand-400' : 'text-dark-muted hover:text-white'}`}
                >
                    UPLOAD FILE
                </button>
            </div>
        </div>

        {inputMode === 'url' ? (
            <div className="flex gap-2">
                <input 
                    type="text" 
                    value={fetchUrl}
                    onChange={(e) => setFetchUrl(e.target.value)}
                    className="flex-1 bg-black border border-dark-border rounded px-3 py-2 text-sm font-mono text-white focus:border-brand-500 outline-none"
                    placeholder="http://localhost:3000/api/job"
                />
                <button 
                    onClick={handleFetchJob}
                    disabled={isGenerating}
                    className="bg-brand-700 hover:bg-brand-600 text-white px-4 py-2 rounded text-xs font-bold tracking-wide disabled:opacity-50"
                >
                    FETCH JOB
                </button>
            </div>
        ) : (
            <div 
                onClick={() => !isGenerating && fileInputRef.current?.click()}
                className={`border border-dashed border-dark-border bg-black/50 rounded p-4 text-center cursor-pointer hover:bg-brand-900/10 hover:border-brand-500/30 transition-colors
                    ${isGenerating ? 'opacity-50 cursor-not-allowed' : ''}
                `}
            >
                <input ref={fileInputRef} type="file" className="hidden" onChange={(e) => handleFiles(e.target.files)} />
                <p className="text-xs text-dark-muted font-mono">{fileName ? fileName : 'CLICK TO LOAD JSON/TEXT FILE'}</p>
            </div>
        )}
    </div>
  );
};
