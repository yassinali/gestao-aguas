export type BankAccountDetails = {
  bankName: string;
  bankAccount: string;
  bankCode: string;
};

export function normalizeBankAccounts(value: unknown): BankAccountDetails[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const record = item as Record<string, unknown>;
    return [{
      bankName: typeof record.bankName === "string" ? record.bankName : "",
      bankAccount: typeof record.bankAccount === "string" ? record.bankAccount : "",
      bankCode: typeof record.bankCode === "string" ? record.bankCode : "",
    }];
  });
}

export function normalizePaymentNumbers(value: unknown, legacyValue?: unknown): string[] {
  if (Array.isArray(value) && value.length) {
    return value.filter((number): number is string => typeof number === "string");
  }
  return typeof legacyValue === "string" && legacyValue.trim()
    ? [legacyValue]
    : [];
}
