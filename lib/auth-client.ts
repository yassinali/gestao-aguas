"use client";

import { createAuthClient } from "better-auth/client";

export const authClient = createAuthClient({
  baseURL:
    typeof window !== "undefined"
      ? window.location.origin
      : process.env.NEXT_PUBLIC_BETTER_AUTH_URL || "https://www.aquaflowmz.space",
});

export const { signUp, signIn, signOut, useSession } = authClient;
