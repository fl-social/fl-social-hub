import type { Member } from "@/lib/types";
import { avatarSrc, displayName, initialsOf } from "@/lib/member-name";

/** Round profile picture, falling back to initials on a soft colour. */
export function MemberAvatar({
  member,
  size = 40,
  className = "",
}: {
  member: Pick<Member, "email"> & Partial<Member>;
  size?: number;
  className?: string;
}) {
  const src = avatarSrc(member);
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.36)) };
  if (src)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" referrerPolicy="no-referrer" className={`shrink-0 rounded-full object-cover ring-2 ring-surface ${className}`} style={style} title={displayName(member)} />;
  return (
    <span className={`grid shrink-0 place-items-center rounded-full bg-surface font-bold text-ink ring-2 ring-surface ${className}`} style={style} title={displayName(member)}>
      {initialsOf(member)}
    </span>
  );
}
