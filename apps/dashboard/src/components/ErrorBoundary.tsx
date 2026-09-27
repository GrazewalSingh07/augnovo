import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State { hasError: boolean; message: string }

export default class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(err: Error): State {
    return { hasError: true, message: err.message || 'Something went wrong.' };
  }

  reset = () => this.setState({ hasError: false, message: '' });

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
        <AlertTriangle size={40} className="text-yellow-400" />
        <h2 className="text-white text-lg font-semibold">Something went wrong</h2>
        <p className="text-muted text-sm max-w-sm">{this.state.message}</p>
        <button
          onClick={this.reset}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white text-sm hover:opacity-90 transition-opacity"
        >
          <RefreshCw size={14} /> Try again
        </button>
      </div>
    );
  }
}
