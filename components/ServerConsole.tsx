import React, { useEffect, useRef } from 'react';
import { LogEntry } from '../types';

interface Props {
  logs: LogEntry[];
}

export const ServerConsole: React.FC<Props> = ({ logs }) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs]);

  return (
    <div className="w-full h-full bg-black border border-dark-border rounded-lg overflow-hidden flex flex-col font-mono text-xs shadow-inner shadow-black/50">
      <div className="bg-dark-card border-b border-dark-border px-3 py-2 flex justify-between items-center">
        <span className="text-dark-muted uppercase tracking-wider font-bold">System Output</span>
        <div className="flex gap-1.5">
          <div className="w-2.5 h-2.5 rounded-full bg-red-500/20 border border-red-500/50"></div>
          <div className="w-2.5 h-2.5 rounded-full bg-yellow-500/20 border border-yellow-500/50"></div>
          <div className="w-2.5 h-2.5 rounded-full bg-green-500/20 border border-green-500/50"></div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-1 font-mono">
        {logs.length === 0 && (
          <div className="text-dark-muted/30 italic text-center mt-10">Waiting for system events...</div>
        )}
        {logs.map((log) => (
          <div key={log.id} className="flex gap-3 animate-fade-in break-all">
            <span className="text-dark-muted shrink-0 opacity-50">[{log.timestamp}]</span>
            <span className={`
              ${log.type === 'info' ? 'text-blue-300' : ''}
              ${log.type === 'success' ? 'text-green-400' : ''}
              ${log.type === 'warning' ? 'text-yellow-400' : ''}
              ${log.type === 'error' ? 'text-red-400 font-bold' : ''}
              ${log.type === 'network' ? 'text-purple-400' : ''}
            `}>
              {log.type === 'network' && '>> '}
              {log.message}
            </span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
};
