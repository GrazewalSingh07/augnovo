export type FeatureName =
  | 'analytics'
  | 'customBranding'
  | 'apiAccess'
  | 'customDomain'
  | 'clientPortal'
  | 'teamEnabled'
  | 'slaGuarantee';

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
    model: 'haiku' | 'sonnet';
    analytics: 'none' | 'basic' | 'advanced' | 'custom';
    support: 'community' | 'email' | 'priority' | 'dedicated';
    slaGuarantee: boolean;
    customBranding: boolean;
    apiAccess: boolean;
    customDomain: boolean;
    clientPortal: boolean;
    teamEnabled: boolean;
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
