export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128
export const PASSWORD_POLICY_MESSAGE =
  "A palavra-passe deve ter entre 8 e 128 caracteres e incluir pelo menos uma letra maiúscula, uma letra minúscula e um número."

export function isStrongPassword(password: string) {
  return (
    password.length >= PASSWORD_MIN_LENGTH &&
    password.length <= PASSWORD_MAX_LENGTH &&
    /\p{Lu}/u.test(password) &&
    /\p{Ll}/u.test(password) &&
    /\p{N}/u.test(password)
  )
}
