import React from 'react';
import LeftPanel from './LeftPanel';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex overflow-hidden">
      {/* Left — marketing panel (dark) */}
      <div className="w-[46%] shrink-0 min-h-screen bg-auth-left flex flex-col overflow-y-auto">
        <LeftPanel />
      </div>

      {/* Right — form panel (white) */}
      <div className="flex-1 min-h-screen bg-white flex items-center justify-center p-10 overflow-y-auto">
        <div className="w-full max-w-lg">{children}</div>
      </div>
    </div>
  );
}
