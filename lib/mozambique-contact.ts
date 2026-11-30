export const MOZAMBIQUE_TAX_ID_ERROR =
  "O NUIT deve ter exactamente 9 dígitos e não pode ser uma sequência como 123456789.";
export const MOZAMBIQUE_PHONE_ERROR =
  "O telefone deve ter 9 dígitos e começar por 82, 83, 84, 85, 86, 87 ou 88. Pode incluir +258.";

function isObviousPlaceholder(digits: string): boolean {
  if (/^(\d)\1+$/.test(digits)) return true;

  const ascending = digits.split("").every(
    (digit, index) => index === 0 || Number(digit) === Number(digits[index - 1]) + 1,
  );
  const descending = digits.split("").every(
    (digit, index) => index === 0 || Number(digit) === Number(digits[index - 1]) - 1,
  );

  return ascending || descending;
}

export function isValidMozambiqueTaxId(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const taxId = value.trim();
  return /^\d{9}$/.test(taxId) && !isObviousPlaceholder(taxId);
}

export function isValidMozambiquePhone(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const phone = value.trim();
  if (!/^\+?[\d\s().-]+$/.test(phone)) return false;

  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("258") && digits.length === 12) {
    digits = digits.slice(3);
  }

  return (
    /^(82|83|84|85|86|87|88)\d{7}$/.test(digits) &&
    !isObviousPlaceholder(digits) &&
    !isObviousPlaceholder(digits.slice(2))
  );
}
