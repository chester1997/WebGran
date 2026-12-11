"use client";

import VideoPlans, { VideoLibraryHero } from "@/components/billing/VideoPlans";

/** Tela de quem ainda não assinou (ou deixou vencer) a Biblioteca de Vídeos. */
export function InlineVideoLibraryOnboarding({ onSubscriptionSuccess, expired }: { onSubscriptionSuccess: () => void; expired?: boolean }) {
  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-5 pb-10">
      <VideoLibraryHero expired={expired} />
      <VideoPlans onPaid={onSubscriptionSuccess} />
    </div>
  );
}
