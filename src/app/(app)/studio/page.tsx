import Link from "next/link";
import { Clapperboard, Sparkles } from "lucide-react";
import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "Studio · Tables" };

export default async function StudioPage() {
  await requireCan((m) => can.createPost(m));
  const cards = [
    { href: "/studio/clips", icon: Sparkles, title: "AI clip cutter", text: "Open a full service or sermon recording. The AI listens, picks the best moments and makes vertical clips with captions." },
    { href: "/studio/editor", icon: Clapperboard, title: "Video editor", text: "Build a video from scratch: put videos and photos in order, trim and split, add text, captions, the logo and music." },
  ];
  return (
    <>
      <PageHeader title="Studio" doodle="clapper" subtitle="Make videos for every platform, right here. Everything is processed on your own device." />
      <div className="grid gap-5 md:grid-cols-2">
        {cards.map((c) => (
          <Link key={c.href} href={c.href} className="card card-hover block p-7">
            <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-lime text-lime-ink"><c.icon className="h-6 w-6" /></span>
            <h2 className="text-xl font-extrabold">{c.title}</h2>
            <p className="mt-2 text-sm text-muted">{c.text}</p>
          </Link>
        ))}
      </div>
      <p className="mt-6 text-xs text-muted">Works best in Chrome, Edge or Safari on a laptop.</p>
    </>
  );
}
