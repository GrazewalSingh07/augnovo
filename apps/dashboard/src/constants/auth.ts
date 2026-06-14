import { Zap, BookOpen, BarChart3, Link2, Brain, TrendingUp } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface FeatureTab {
  id: string;
  label: string;
  icon: LucideIcon;
}

export interface FeatureCard {
  id: string;
  icon: LucideIcon;
  title: string;
  description: string;
}

export const FEATURE_TABS: FeatureTab[] = [
  { id: 'integration',     label: 'Integration',     icon: Zap },
  { id: 'knowledge-store', label: 'Knowledge Store',  icon: BookOpen },
  { id: 'analytics',       label: 'Analytics',        icon: BarChart3 },
];

export const FEATURE_CARDS: FeatureCard[] = [
  {
    id: 'integration',
    icon: Link2,
    title: 'Seamless Integration',
    description: 'Connect Augnovo with your existing tools and workflows.',
  },
  {
    id: 'knowledge',
    icon: Brain,
    title: 'Knowledge Training',
    description: 'Train chatbots using your company content and documents.',
  },
  {
    id: 'analytics',
    icon: TrendingUp,
    title: 'Analytics & Insights',
    description: 'Monitor conversations, engagement and chatbot performance.',
  },
];

export const HERO = {
  line1: 'Build Intelligent',
  line2Accent: 'Chatbots',
  line2Rest: ' That Scale',
  subtitle:
    'Create, customize, and deploy AI-powered chat experiences across your websites, products, and customer support channels.',
};

export const CHAT_PREVIEW = {
  placeholder: 'Ask Augnovo anything...',
  sampleQuestion: 'How do I integrate Augnovo into our system?',
  apiCardTitle: 'Use our API key to connect Augnovo',
  apiCardSub: 'Secure, simple, and developer-friendly integration.',
  apiDocsLabel: 'View API Docs',
  footerText: "Not sure where to start? Ask anything and we'll help you.",
};
