import { Globe, BookOpen, Code, Layout } from 'lucide-react';

export const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'embed', label: 'Chatbot & Embed' },
  { id: 'knowledge', label: 'Knowledge Base' },
  { id: 'lead-form', label: 'Lead Form' },
  { id: 'leads', label: 'Leads & Chats' },
  { id: 'privacy', label: 'Privacy' },
] as const;

export const INSTALLATION_GUIDES = [
  { icon: Globe, title: 'WordPress', description: 'Step by step guide to install on WordPress.', color: 'text-blue-400' },
  { icon: BookOpen, title: 'MERN Stack', description: 'Guide to install on MERN stack apps.', color: 'text-green-400' },
  { icon: Code, title: 'HTML Website', description: 'Add chatbot to your static HTML site.', color: 'text-orange-400' },
  { icon: Layout, title: 'React', description: 'Install chatbot on your React app.', color: 'text-purple-400' },
];

export const SAMPLE_MESSAGES = [
  { role: 'bot', text: 'Hi! How can I help you today?', time: '10:30 AM' },
  { role: 'user', text: 'What can you help me with?', time: '10:31 AM' },
  { role: 'bot', text: 'I can answer questions based on the documents and knowledge base that has been uploaded to this bot.', time: '10:31 AM' },
];

export const TAG_COLORS: Record<string, string> = {
  test: 'bg-yellow-500/20 text-yellow-400',
  hot: 'bg-red-500/20 text-red-400',
  resolved: 'bg-green-500/20 text-green-400',
  followup: 'bg-blue-500/20 text-blue-400',
};
