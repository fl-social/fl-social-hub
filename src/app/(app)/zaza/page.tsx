import { requireMember } from "@/lib/session";
import { geminiConfigured } from "@/lib/gemini";
import { ZazaChat } from "@/components/zaza-chat";
import { ZazaAvatar } from "@/components/zaza-avatar";
import { Flower, Sparkle } from "@/components/ui";
import { assistantName } from "@/lib/assistant";

export default async function ZazaPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireMember();
  const { q } = await searchParams;
  const name = await assistantName();
  return (
    <div className="mx-auto max-w-4xl">
      <div className="relative mb-6 flex items-center gap-4 overflow-hidden rounded-[2rem] bg-lavender p-5 text-lavender-ink glass animate-rise">
        <Flower className="absolute -right-6 -bottom-8 h-32 w-32 text-surface/60 animate-spin-slow" />
        <ZazaAvatar size={72} className="relative animate-float" />
        <div className="relative">
          <h1 className="flex items-center gap-2 text-3xl font-extrabold sm:text-4xl">{name} <Sparkle className="h-5 w-5 text-accent animate-twinkle" /></h1>
          <p className="text-sm opacity-90 sm:text-base">Your assistant for captions, content ideas and team catch-ups. It only sees the groups you can access.</p>
        </div>
      </div>
      <div className="card overflow-hidden">
        <ZazaChat enabled={geminiConfigured()} initialPrompt={q?.slice(0, 500)} />
      </div>
    </div>
  );
}
