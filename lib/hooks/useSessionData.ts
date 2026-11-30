"use client";

import { useState, useEffect } from "react";
import { useSession as betterUseSession } from "@/lib/auth-client";
import { isSuperAdminEmail } from "@/lib/super-admin";

type SessionState = {
  data: any;
  isPending: boolean;
  error?: any;
};

export function useSessionData() {
  const [state, setState] = useState<SessionState>({ data: null, isPending: true });

  useEffect(() => {
    // useSession do Better Auth já possui subscribe
    const unsubscribe = (betterUseSession as any)?.subscribe?.((value: any) => {
      const session = value.data ?? null;
      setState({
        data: session && isSuperAdminEmail(session.user?.email)
          ? { ...session, user: { ...session.user, role: "ADMIN" } }
          : session,
        isPending: value.isPending ?? false,
        error: value.error ?? null,
      });
    });

    return () => unsubscribe?.();
  }, []);

  return state;
}
