export type FeatureName =
  | 'analytics'
  | 'customBranding'
  | 'customDomain'
  | 'clientPortal'
  | 'teamEnabled'
  | 'slaGuarantee'
  | 'connectors'
  | 'docsConnector';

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
    docsConnector: boolean;
  };
  usage: {
    projects: number;
    bots: number;
    storageMB: number;
    teamMembers: number;
  };
  // Paid add-ons layered on the plan (see billing → Add-ons)
  addons?: {
    connectors: { status: 'active' | 'cancelling'; endsAt: string | null } | null;
    docsConnector: { status: 'active' | 'cancelling'; endsAt: string | null } | null;
    customDomainProjects: string[]; // project ids with a live custom-domain add-on
    freeFeatures?: string[];        // add-on features Heimdall has made free for everyone
  };
}

export interface PlanLimitError {
  code: 'PLAN_LIMIT_EXCEEDED' | 'ADDON_REQUIRED';
  message: string;
  feature?: FeatureName;
  featureLabel?: string; // display name when it differs from the feature key (e.g. Leads gated by analytics)
  resource?: QuotaResource;
  currentPlan: string;
  requiredPlan: string;
  current?: number;
  limit?: number;
  upgradeUrl: string;
  projectId?: string;
}
