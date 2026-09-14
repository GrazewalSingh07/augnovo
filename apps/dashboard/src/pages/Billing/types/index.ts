export interface PlanCardProps {
  planId: string;
  name: string;
  description: string;
  price: string;
  period: string;
  isCurrent: boolean;
  isFree: boolean;
  isEnterprise?: boolean;
  features: string[];
  interval: string;
  offerLabel?: string;
  discountedPrice?: string;
  savingLabel?: string;
  discountPct?: number;
}
