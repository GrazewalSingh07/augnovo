import React from 'react';
import LeftPanel from './LeftPanel';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex bg-auth-left overflow-hidden">
      {/* Left — marketing panel */}
      <div className="w-[46%] shrink-0 min-h-screen bg-auth-left flex flex-col overflow-y-auto">
        <LeftPanel />
      </div>

      {/* Right — form panel */}
      <div className="flex-1 min-h-screen bg-auth-right flex items-center justify-center p-10">
        <div className="w-full max-w-md">{children}</div>
      </div>
    </div>
  );
}
