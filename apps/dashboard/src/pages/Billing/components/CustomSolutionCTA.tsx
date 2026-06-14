import Button from '@/components/ui/Button';
import { CUSTOM_SOLUTION } from '@/constants/billing';

export default function CustomSolutionCTA() {
  return (
    <div className="bg-card border border-border rounded-xl px-8 py-6 flex items-center justify-between gap-6">
      <div>
        <h3 className="text-white text-lg font-bold mb-1">{CUSTOM_SOLUTION.title}</h3>
        <p className="text-muted text-sm max-w-xl">{CUSTOM_SOLUTION.description}</p>
      </div>
      <Button className="shrink-0">{CUSTOM_SOLUTION.cta}</Button>
    </div>
  );
}
