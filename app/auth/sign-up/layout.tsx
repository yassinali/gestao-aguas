import type React from "react";
import { redirectSignedInUser } from "@/lib/auth-page-redirect";

export default async function SignUpLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await redirectSignedInUser();
  return children;
}
