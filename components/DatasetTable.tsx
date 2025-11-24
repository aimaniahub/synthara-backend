import React from 'react';
import { DatasetResult } from '../types';
import { DownloadIcon, LoaderIcon, SparklesIcon } from './Icons';

interface Props {
  result: DatasetResult | null;
  isProcessing?: boolean;
  onClean?: () => void;
  isCleaning?: boolean;
}

export const DatasetTable: React.FC<Props> = ({ result, isProcessing = false, onClean, isCleaning = false }) => {
  if (!result) return null;

  const handleDownload = () => {
    const blob = new Blob([result.csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `synthara_export_${result.timestamp}.csv`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  // If we haven't parsed headers yet, show a placeholder
  const hasHeaders = result.headers.length > 0;
  const isEmpty = result.parsedData.length === 0;

  return (
    <div className="w-full animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-4">
        <div>
          <div className="flex items-center gap-2">
             <h3 className="text-lg font-semibold text-white">Generated Dataset</h3>
             {isProcessing && <span className="text-xs px-2 py-0.5 rounded bg-brand-500/20 text-brand-300 border border-brand-500/30 animate-pulse">Live Updating</span>}
             {isCleaning && <span className="text-xs px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 animate-pulse">Enriching...</span>}
          </div>
          <p className="text-sm text-dark-muted">Query: "{result.query}"</p>
        </div>
        
        <div className="flex items-center gap-3">
          {onClean && !isProcessing && !isEmpty && (
             <button
               onClick={onClean}
               disabled={isCleaning}
               title="Use Google Search to fill missing values and fix types"
               className={`flex items-center space-x-2 px-4 py-2 rounded-lg transition-all duration-200 shadow-lg font-medium text-sm border border-transparent
                 ${isCleaning 
                    ? 'bg-purple-900/20 text-purple-400 cursor-wait border-purple-500/30' 
                    : 'bg-dark-card hover:bg-dark-border hover:border-brand-500/30 text-purple-300 border-dark-border shadow-black/20'
                 }`}
             >
               {isCleaning ? <LoaderIcon className="w-4 h-4 animate-spin" /> : <SparklesIcon className="w-4 h-4" />}
               <span>{isCleaning ? 'Enriching...' : 'Smart Fix'}</span>
             </button>
          )}

          <button
            onClick={handleDownload}
            disabled={isEmpty}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg transition-all duration-200 shadow-lg font-medium text-sm ${
              isEmpty 
               ? 'bg-dark-border text-dark-muted cursor-not-allowed' 
               : 'bg-brand-600 hover:bg-brand-500 text-white shadow-brand-900/30'
            }`}
          >
            <DownloadIcon className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <div className="w-full overflow-hidden rounded-xl border border-dark-border bg-dark-card shadow-xl min-h-[200px] relative transition-all duration-300">
        {/* Overlay for cleaning state */}
        {isCleaning && (
            <div className="absolute inset-0 z-20 bg-dark-bg/60 backdrop-blur-sm flex items-center justify-center flex-col gap-3">
                <LoaderIcon className="w-8 h-8 text-purple-400 animate-spin" />
                <p className="text-sm font-medium text-purple-200">Searching & Enriching Data...</p>
            </div>
        )}

        <div className="overflow-x-auto max-h-[600px]">
          <table className="w-full text-left border-collapse relative">
            <thead className="sticky top-0 bg-dark-bg z-10 shadow-sm">
              <tr className="border-b border-dark-border">
                {hasHeaders ? (
                  result.headers.map((header, i) => (
                    <th 
                      key={i} 
                      className="p-4 text-xs font-mono uppercase tracking-wider text-brand-200 font-medium whitespace-nowrap bg-dark-bg"
                    >
                      {header.replace(/_/g, ' ')}
                    </th>
                  ))
                ) : (
                  // Placeholder headers while waiting for first chunk
                  [1,2,3,4].map(i => (
                    <th key={i} className="p-4 text-xs text-dark-border font-mono">Waiting for schema...</th>
                  ))
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-dark-border">
              {result.parsedData.map((row, rowIndex) => (
                <tr 
                  key={rowIndex} 
                  className="hover:bg-brand-900/10 transition-colors duration-150 group animate-fade-in"
                >
                  {result.headers.map((header, colIndex) => {
                    const value = row[header];
                    const isUrl = value?.startsWith('http');
                    return (
                      <td key={colIndex} className="p-4 text-sm text-dark-text whitespace-nowrap max-w-[300px] overflow-hidden text-ellipsis">
                        {isUrl ? (
                          <a 
                            href={value} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="text-brand-400 hover:text-brand-300 underline decoration-brand-400/30"
                          >
                            View Source
                          </a>
                        ) : (
                          value || <span className="text-dark-muted italic text-xs">null</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
              
              {/* Empty State */}
              {!hasHeaders && isProcessing && (
                 <tr>
                    <td colSpan={4} className="p-8 text-center text-dark-muted">
                       <div className="flex flex-col items-center justify-center space-y-3">
                          <LoaderIcon className="w-6 h-6 animate-spin text-brand-500" />
                          <span>Analyzing structure...</span>
                       </div>
                    </td>
                 </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Bottom Loading Indicator */}
        {isProcessing && hasHeaders && (
          <div className="bg-brand-900/20 p-2 border-t border-brand-900/30 flex justify-center items-center space-x-2 text-xs text-brand-300 sticky bottom-0 backdrop-blur-sm">
             <LoaderIcon className="w-3 h-3 animate-spin" />
             <span>Fetching more rows...</span>
          </div>
        )}
        
        <div className="bg-dark-bg/50 p-3 border-t border-dark-border flex justify-between items-center text-xs text-dark-muted sticky bottom-0 z-10 backdrop-blur-md">
          <span>{result.parsedData.length} rows extracted</span>
          <span>Generated by Gemini 2.5 Flash</span>
        </div>
      </div>
    </div>
  );
};