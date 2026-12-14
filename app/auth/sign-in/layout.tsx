import type React from "react";
import { redirectSignedInUser } from "@/lib/auth-page-redirect";

export default async function SignInLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await redirectSignedInUser();
  return children;
}
