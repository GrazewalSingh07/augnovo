export type FeatureName =
  | 'analytics'
  | 'customBranding'
  | 'customDomain'
  | 'clientPortal'
  | 'teamEnabled'
  | 'slaGuarantee'
  | 'connectors';

export type QuotaResource = 'projects' | 'bots' | 'storageMB' | 'teamMembers' | 'pagesPerCrawl';

export interface Entitlements {
  plan: { slug: string; name: string; price: number; isEnterprise?: boolean };
  limits: {
    projects: number;
    bots: number;
    tokensPerMonth: number;
    knowledgeSources: number;
    storageMB: number;
    pagesPerCrawl: number;
    teamMembers: number;
  };
  features: {
    model: 'flash' | 'pro' | 'haiku' | 'sonnet';
    analytics: 'none' | 'basic' | 'advanced' | 'custom';
    support: 'community' | 'email' | 'priority' | 'dedicated';
    slaGuarantee: boolean;
    customBranding: boolean;
    customDomain: boolean;
    clientPortal: boolean;
    teamEnabled: boolean;
    connectors: boolean;
  };
  usage: {
    projects: number;
    bots: number;
    storageMB: number;
    teamMembers: number;
  };
}

export interface PlanLimitError {
  code: 'PLAN_LIMIT_EXCEEDED';
  message: string;
  feature?: FeatureName;
  resource?: QuotaResource;
  currentPlan: string;
  requiredPlan: string;
  current?: number;
  limit?: number;
  upgradeUrl: string;
}
