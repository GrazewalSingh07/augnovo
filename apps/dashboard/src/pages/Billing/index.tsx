import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import CurrentPlanCard from './components/CurrentPlanCard';
import AvailablePlans from './components/AvailablePlans';
import CompareFeatures from './components/CompareFeatures';
import CustomSolutionCTA from './components/CustomSolutionCTA';

export default function Billing() {
  const navigate = useNavigate();

  return (
    <div className="p-8 max-w-[1200px] mx-auto flex flex-col gap-10">
      {/* Header */}
      <div>
        <button onClick={() => navigate(-1)} className="text-muted hover:text-white mb-2 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-2xl font-bold text-white">Billing & Plans</h1>
        <p className="text-muted text-sm mt-1 max-w-lg">
          Manage your subscription, view current usage, and upgrade your plan to unlock higher limits and advanced enterprise features.
        </p>
      </div>

      <CurrentPlanCard />
      <AvailablePlans />
      <CompareFeatures />
      <CustomSolutionCTA />
    </div>
  );
}
