"use client";

import { useEffect, useState } from "react";
import { AppHeader } from "@/components/HeaderWidget";
import { NewsFeed } from "@/components/NewsFeed";
import type { MemberProfile, UserRole } from "@/types/database";

export interface FamilyContextState {
  email: string;
  role: UserRole;
  hasSmallChildren: boolean;
  familyMembers: MemberProfile[];
}

export function PortalShell({
  children,
  onContextLoaded,
}: {
  children: React.ReactNode;
  onContextLoaded?: (ctx: FamilyContextState) => void;
}) {
  const [ctx, setCtx] = useState<FamilyContextState | null>(null);
  const [showNewsFeed, setShowNewsFeed] = useState(true);

  useEffect(() => {
    fetch("/api/family")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setCtx(d);
          onContextLoaded?.(d);
        }
      })
      .catch(() => {});

    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setShowNewsFeed(d.show_news_feed_after_signin !== false);
        }
      })
      .catch(() => {});
  }, []);

  const primaryMember =
    ctx?.familyMembers.find((m) => m.auth_user_id) || ctx?.familyMembers[0];
  const userName = primaryMember
    ? `${primaryMember.first_name} ${primaryMember.last_name}`
    : undefined;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <AppHeader role={ctx?.role} userEmail={ctx?.email} userName={userName} />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">{children}</main>
      {showNewsFeed && <NewsFeed compact />}
    </div>
  );
}
