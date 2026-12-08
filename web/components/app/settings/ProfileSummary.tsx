"use client";

import { useUser } from "@clerk/nextjs";
import { UserIcon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { initials } from "@/lib/format";
import s from "./Settings.module.css";

/**
 * Who is signed in, at the top of Settings. Read from Clerk's client session (as AccountMenu and
 * ProfileForm do), not with `currentUser()` on the server: that call is an uncached fetch, which
 * outside a <Suspense> blocks the whole route under Cache Components. The client session is also
 * the one ProfileForm updates, so a rename shows here straight away. Until Clerk has loaded, the
 * card keeps its size (the 48px avatar sets its height) so the list below doesn't move.
 */
export function ProfileSummary() {
  const { user, isLoaded } = useUser();

  if (!isLoaded || !user) {
    return (
      <div className={`${s.card} ${s.profile}`} aria-busy="true">
        <span className={s.avatar} aria-hidden="true" />
        <div className={s.who}>
          <span className={s.placeholderLine} style={{ width: 160 }} />
          <span className={s.placeholderLine} style={{ width: 200 }} />
        </div>
      </div>
    );
  }

  const name = user.fullName ?? "";
  const email = user.primaryEmailAddress?.emailAddress ?? "";

  return (
    <div className={`${s.card} ${s.profile}`}>
      <span className={s.avatar} aria-hidden="true">
        {name ? initials(name) : <Icon icon={UserIcon} size={22} />}
      </span>
      <div className={s.who}>
        <span className={s.name}>{name || email}</span>
        {name && email && <span className={s.email}>{email}</span>}
      </div>
    </div>
  );
}
