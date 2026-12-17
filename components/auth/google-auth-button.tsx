"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { signIn } from "@/lib/auth-client"

type GoogleAuthButtonProps = {
  callbackURL: string
  newUserCallbackURL?: string
}

export function GoogleAuthButton({
  callbackURL,
  newUserCallbackURL,
}: GoogleAuthButtonProps) {
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSignIn = async () => {
    setIsLoading(true)
    setError(null)

    try {
      const result = await signIn.social({
        provider: "google",
        callbackURL,
        ...(newUserCallbackURL ? { newUserCallbackURL } : {}),
      })

      if (result.error) {
        setError(result.error.message || "Não foi possível iniciar sessão com o Google.")
      }
    } catch (signInError) {
      setError(
        signInError instanceof Error
          ? signInError.message
          : "Não foi possível iniciar sessão com o Google.",
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        className="w-full cursor-pointer"
        onClick={handleSignIn}
        disabled={isLoading}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 48 48"
          className="mr-2 size-5"
        >
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.73 7.18l7.63 5.92c4.45-4.11 7.14-10.16 7.14-17.57Z" />
          <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.95 23.95 0 0 0 0 21.56l7.98-6.19Z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.88l-7.63-5.92c-2.12 1.42-4.84 2.26-8.27 2.26-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
        </svg>
        {isLoading ? "A ligar ao Google..." : "Continuar com Google"}
      </Button>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  )
}
