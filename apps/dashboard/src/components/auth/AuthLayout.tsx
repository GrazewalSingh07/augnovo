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
        <div className="min-h-full flex items-center justify-center px-5 sm:px-8 md:px-10 py-6 md:py-8">
          <div className="w-full max-w-lg">
            {/* The left panel carries the logo from md up; below that it sits
                with the form, aligned to the same left edge as the heading. */}
            <Link to="/" aria-label="Augnovo" className="md:hidden inline-block mb-8">
              <Logo size="lg" className="text-gray-900" />
            </Link>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
