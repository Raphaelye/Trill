"use client";

import { SignOutButton, useUser } from "@clerk/nextjs";
import {
  CreditCardIcon,
  Logout01Icon,
  Shield01Icon,
  UserIcon,
} from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { MenuButton, MenuHeader, MenuLink, Popover } from "@/components/ui/Popover";
import { ROUTES } from "@/lib/routes";
import s from "./AppShell.module.css";

/** The person's menu at the right of the top bar: who is signed in, their settings, log out. */
export function AccountMenu() {
  const { user } = useUser();
  const name = user?.fullName || user?.primaryEmailAddress?.emailAddress || "Your account";
  const email = user?.fullName ? user.primaryEmailAddress?.emailAddress : undefined;

  return (
    <Popover
      triggerClassName={s.avatar}
      triggerLabel="Account menu"
      label="Account"
      trigger={<Icon icon={UserIcon} size={20} />}
    >
      <MenuHeader title={name} meta={email} />
      <MenuLink href={ROUTES.settingsProfile} icon={UserIcon} label="Profile" />
      <MenuLink href={ROUTES.settingsSecurity} icon={Shield01Icon} label="Security & sessions" />
      <MenuLink href={ROUTES.settingsPlan} icon={CreditCardIcon} label="Plan & billing" />
      <SignOutButton redirectUrl={ROUTES.home}>
        <MenuButton icon={Logout01Icon} label="Log out" />
      </SignOutButton>
    </Popover>
  );
}
