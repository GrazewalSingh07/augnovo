import React from 'react';
import LeftPanel from './LeftPanel';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-screen flex overflow-hidden">
      {/* Left — marketing panel (dark), scrolls internally if needed */}
      <div className="w-[46%] shrink-0 h-screen bg-auth-left flex flex-col overflow-y-auto">
        <LeftPanel />
      </div>

      {/* Right — form panel (white). The outer scroll owns overflow; the inner
          wrapper stays min-h-screen so content vertically centers when it
          fits and top-aligns naturally when it doesn't. */}
      <div className="flex-1 h-screen bg-white overflow-y-auto">
        <div className="min-h-full flex items-center justify-center px-10 py-8">
          <div className="w-full max-w-lg">{children}</div>
        </div>
      </div>
    </div>
  );
}
