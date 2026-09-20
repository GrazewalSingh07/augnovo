import { useState } from 'react';
import Button from '@/components/ui/Button';
import { CUSTOM_SOLUTION } from '@/constants/billing';
import SalesInquiryModal from './SalesInquiryModal';

export default function CustomSolutionCTA() {
  const [showModal, setShowModal] = useState(false);

  return (
    <>
      <div className="bg-card border border-border rounded-xl px-5 md:px-8 py-5 md:py-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 md:gap-6">
        <div>
          <h3 className="text-white text-lg font-bold mb-1">{CUSTOM_SOLUTION.title}</h3>
          <p className="text-muted text-sm max-w-xl">{CUSTOM_SOLUTION.description}</p>
        </div>
        <Button className="shrink-0 w-full md:w-auto" onClick={() => setShowModal(true)}>{CUSTOM_SOLUTION.cta}</Button>
      </div>

      <SalesInquiryModal open={showModal} onClose={() => setShowModal(false)} />
    </>
  );
}
