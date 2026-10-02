import React from 'react';
import { Link } from 'react-router-dom';
import LeftPanel from './LeftPanel';
import Logo from '@/components/ui/Logo';

export default function AuthLayout({ children, left }: { children: React.ReactNode; left?: React.ReactNode }) {
  return (
    <div className="h-screen flex overflow-hidden">
      {/* Left — marketing panel (dark) by default, or a custom panel (e.g. the
          client portal's animated project panel). Hidden on mobile so the form
          gets the full viewport; from md up it takes ~46% and scrolls internally. */}
      <div className="hidden md:flex md:w-[46%] shrink-0 h-screen bg-auth-left flex-col overflow-y-auto">
        {left ?? <LeftPanel />}
      </div>

      {/* Right — form panel (white). The outer scroll owns overflow; the inner
          wrapper stays min-h-full so content vertically centers when it fits
          and top-aligns naturally when it doesn't. */}
      <div className="flex-1 h-screen bg-white overflow-y-auto">
        {/* Mobile-only brand bar — the left panel (which carries the logo) is hidden below md */}
        <div className="md:hidden sticky top-0 z-10 flex items-center justify-center px-5 py-4 bg-white/90 backdrop-blur border-b border-gray-100 text-gray-900">
          <Link to="/" aria-label="Augnovo"><Logo size="md" className="text-gray-900" /></Link>
        </div>
        <div className="min-h-full flex items-center justify-center px-5 sm:px-8 md:px-10 py-6 md:py-8">
          <div className="w-full max-w-lg">{children}</div>
        </div>
      </div>
    </div>
  );
}
