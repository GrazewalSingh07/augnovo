import Lottie from 'lottie-react';
import botAnimation from '@/assets/portal-bot.json';

// Animated left panel for the CLIENT portal auth pages. Deliberately carries
// no Augnovo marketing — the audience is the agency's client. Vivid purple
// gradient with a looping Lottie robot (free LottieFiles animation shipped
// locally at src/assets/portal-bot.json — swap the file to change the vibe).

export default function PortalLeftPanel({ projectName, logoUrl }: { projectName?: string; logoUrl?: string | null }) {
  return (
    <div className="relative flex-1 flex flex-col items-center justify-center overflow-hidden px-10 bg-gradient-to-br from-[#8B7CFF] via-[#6C5CE7] to-[#3B2BA8]">

      {/* Soft light blooms */}
      <div className="pointer-events-none absolute -top-20 -left-20 w-[300px] h-[300px] rounded-full bg-white/10 blur-[80px]" />
      <div className="pointer-events-none absolute bottom-[-100px] right-[-60px] w-[320px] h-[320px] rounded-full bg-[#26158C]/50 blur-[90px]" />

      {/* Floating sparkles */}
      <div className="pointer-events-none absolute top-[20%] left-[16%] w-2 h-2 rounded-full bg-white/50 portal-orb" />
      <div className="pointer-events-none absolute top-[28%] right-[18%] w-1.5 h-1.5 rounded-full bg-white/40 portal-orb-reverse" />
      <div className="pointer-events-none absolute bottom-[26%] left-[22%] w-1.5 h-1.5 rounded-full bg-white/30 portal-orb-slow" />

      {/* Lottie robot */}
      <div className="relative z-10 w-full max-w-[300px] aw-fade-in">
        <Lottie animationData={botAnimation} loop autoplay />
      </div>

      {/* Project identity — kept clear of the animation's bounding box */}
      <div className="relative z-10 text-center mt-6 aw-fade-in">
        {logoUrl ? (
          <img src={logoUrl} alt={projectName} className="h-10 mx-auto mb-3 object-contain" />
        ) : null}
        <h2 className="text-white text-2xl font-bold tracking-tight">{projectName || 'Client Portal'}</h2>
        <p className="text-white/70 text-sm mt-1.5 max-w-[280px] mx-auto">
          Your project dashboard — conversations, leads & progress in one place.
        </p>
      </div>
    </div>
  );
}
