import React from 'react';
import { TableIcon } from './Icons';

export const Header: React.FC = () => {
  return (
    <header className="w-full border-b border-dashed border-brand-900/50 bg-black sticky top-0 z-50">
      <div className="max-w-full mx-auto px-4 h-12 flex items-center justify-between font-mono">
        <div className="flex items-center space-x-3">
          <div className="w-6 h-6 bg-brand-900 rounded flex items-center justify-center">
            <TableIcon className="w-4 h-4 text-brand-400" />
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-bold text-brand-500 tracking-tight">
              SYNTHARA.NODE
            </h1>
            <span className="text-xs text-dark-muted px-2 py-0.5 bg-dark-card rounded border border-dark-border">v2.5.0-rc</span>
          </div>
        </div>
        <div className="flex items-center space-x-4">
          <div className="flex items-center gap-2">
             <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
             <span className="text-xs text-brand-400 uppercase tracking-widest">System Online</span>
          </div>
        </div>
      </div>
    </header>
  );
};
