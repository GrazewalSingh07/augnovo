import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, ArrowRight, Rocket, FolderKanban, Bot, BookOpen, Code2, Check } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useProjects, useBots, useDashboardStats } from '@/hooks/queries';
import { useInvalidateMe } from '@/hooks/queries/useMe';
import api from '@/services/client';

/**
 * A sticky bottom-right coach that walks a new user through their first bot.
 * Steps advance automatically from real state — creating a project moves
 * them from step 1 to step 2, etc. Completion is stored server-side on the
 * User document so this doesn't reappear on other devices.
 *
 * Renders nothing when:
 *  - the user is signed out
 *  - `onboardingCompleted` is already true
 *  - the user manually dismissed this session (localStorage flag)
 */

type StepId = 'project' | 'bot' | 'knowledge' | 'embed';

const DISMISSED_KEY = 'augnovo:onboarding-dismissed-session';

interface Step {
  id: StepId;
  index: number;
  icon: LucideIcon;
  title: string;
  description: string;
  cta: string;
  navigateTo: (ctx: { firstProjectId?: string; firstBotId?: string }) => string;
}

const STEPS: Step[] = [
  {
    id: 'project',
    index: 1,
    icon: FolderKanban,
    title: 'Create your first project',
    description: 'Every bot lives inside a project. It groups your bots, docs, and analytics under one client or brand.',
    cta: 'Create project',
    navigateTo: () => '/projects',
  },
  {
    id: 'bot',
    index: 2,
    icon: Bot,
    title: 'Create your first bot',
    description: 'Pick a template that matches your use case, or start blank. You can customize everything later.',
    cta: 'Open project',
    navigateTo: ({ firstProjectId }) => firstProjectId ? `/projects/${firstProjectId}` : '/projects',
  },
  {
    id: 'knowledge',
    index: 3,
    icon: BookOpen,
    title: 'Add knowledge',
    description: 'Upload a PDF or crawl your website so your bot has real content to answer from.',
    cta: 'Add knowledge',
    navigateTo: ({ firstBotId }) => firstBotId ? `/bots/${firstBotId}?tab=knowledge` : '/',
  },
  {
    id: 'embed',
    index: 4,
    icon: Code2,
    title: 'Embed on your site',
    description: 'Copy one line of HTML and paste it into your site — that\'s all. Your bot goes live instantly.',
    cta: 'Get embed code',
    navigateTo: ({ firstBotId }) => firstBotId ? `/bots/${firstBotId}?tab=embed` : '/',
  },
];

export default function OnboardingCoach() {
  const user = useAuthStore((s) => s.user);
  const nav = useNavigate();
  const invalidateMe = useInvalidateMe();
  const [collapsed, setCollapsed] = useState(false);
  const [dismissedThisSession, setDismissedThisSession] = useState(
    () => sessionStorage.getItem(DISMISSED_KEY) === '1',
  );

  const { data: projects = [] } = useProjects();
  const { data: bots = [] } = useBots();
  const { data: stats } = useDashboardStats();

  const currentStep = useMemo<Step | null>(() => {
    if (projects.length === 0) return STEPS[0];
    if (bots.length === 0) return STEPS[1];
    if ((stats?.totalDocuments ?? 0) === 0) return STEPS[2];
    return STEPS[3];
  }, [projects.length, bots.length, stats?.totalDocuments]);

  // Bail early — nothing to show
  if (!user) return null;
  if (user.onboardingCompleted) return null;
  if (dismissedThisSession) return null;
  if (!currentStep) return null;

  const ctx = {
    firstProjectId: projects[0]?._id,
    firstBotId: bots[0]?._id,
  };

  const goToStep = () => {
    nav(currentStep.navigateTo(ctx));
    setCollapsed(true); // step out of the way once they've moved
  };

  const finishForever = async () => {
    try {
      await api.post('/auth/onboarding-complete');
      invalidateMe();
    } catch { /* fire-and-forget — worst case the coach shows again on reload */ }
  };

  const skipTour = () => {
    finishForever();
  };

  const hideForSession = () => {
    sessionStorage.setItem(DISMISSED_KEY, '1');
    setDismissedThisSession(true);
  };

  const Icon = currentStep.icon;

  // Collapsed pill — click to expand back
  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        className="fixed bottom-4 right-4 z-40 flex items-center gap-2 bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-accent/90 text-white rounded-full px-4 py-2.5 shadow-xl border border-white/10 transition-all"
      >
        <Rocket size={14} />
        <span className="text-xs font-semibold">Getting started · {currentStep.index}/4</span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-4 right-4 z-40 w-[340px] bg-card border border-border rounded-2xl shadow-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-start justify-between px-4 pt-4 pb-2">
        <div className="flex items-center gap-2 text-white text-xs font-semibold uppercase tracking-wide">
          <Rocket size={14} className="text-accent" />
          Getting started
        </div>
        <button
          onClick={hideForSession}
          className="text-muted hover:text-white transition-colors -mt-1 -mr-1"
          title="Hide for now"
        >
          <X size={16} />
        </button>
      </div>

      {/* Progress dots */}
      <div className="flex items-center gap-1.5 px-4 mb-4">
        {STEPS.map((s) => {
          const done = s.index < currentStep.index;
          const active = s.index === currentStep.index;
          return (
            <div
              key={s.id}
              className={`h-1 rounded-full flex-1 transition-colors ${
                done ? 'bg-green-400' : active ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]' : 'bg-white/10'
              }`}
              title={s.title}
            />
          );
        })}
      </div>

      {/* Body */}
      <div className="px-4 pb-4">
        <div className="flex items-start gap-3 mb-3">
          <div className="w-10 h-10 rounded-xl bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0">
            <Icon size={18} className="text-accent" />
          </div>
          <div>
            <p className="text-white text-sm font-semibold">{currentStep.title}</p>
            <p className="text-muted text-xs mt-0.5">Step {currentStep.index} of {STEPS.length}</p>
          </div>
        </div>

        <p className="text-muted text-xs leading-relaxed mb-4">
          {currentStep.description}
        </p>

        <button
          onClick={goToStep}
          className="w-full flex items-center justify-center gap-1.5 bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-accent/90 text-white rounded-lg py-2.5 text-sm font-semibold transition-colors"
        >
          {currentStep.cta} <ArrowRight size={14} />
        </button>

        <div className="flex items-center justify-between mt-3">
          <button
            onClick={skipTour}
            className="text-muted hover:text-white text-[11px] transition-colors"
          >
            Skip tour
          </button>
          {currentStep.id === 'embed' && (
            <button
              onClick={finishForever}
              className="flex items-center gap-1 text-green-400 hover:text-green-300 text-[11px] font-medium transition-colors"
            >
              <Check size={11} /> Mark done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
