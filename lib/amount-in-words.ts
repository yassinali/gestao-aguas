const units = [
  "zero",
  "um",
  "dois",
  "três",
  "quatro",
  "cinco",
  "seis",
  "sete",
  "oito",
  "nove",
  "dez",
  "onze",
  "doze",
  "treze",
  "catorze",
  "quinze",
  "dezasseis",
  "dezassete",
  "dezoito",
  "dezanove",
];

const tens = [
  "",
  "",
  "vinte",
  "trinta",
  "quarenta",
  "cinquenta",
  "sessenta",
  "setenta",
  "oitenta",
  "noventa",
];

const hundreds = [
  "",
  "cento",
  "duzentos",
  "trezentos",
  "quatrocentos",
  "quinhentos",
  "seiscentos",
  "setecentos",
  "oitocentos",
  "novecentos",
];

function underOneThousand(value: number): string {
  if (value < 20) return units[value];
  if (value < 100) {
    const remainder = value % 10;
    return remainder
      ? `${tens[Math.floor(value / 10)]} e ${units[remainder]}`
      : tens[Math.floor(value / 10)];
  }
  if (value === 100) return "cem";

  const remainder = value % 100;
  return remainder
    ? `${hundreds[Math.floor(value / 100)]} e ${underOneThousand(remainder)}`
    : hundreds[Math.floor(value / 100)];
}

function integerToWords(value: number): string {
  if (value === 0) return units[0];
  if (!Number.isSafeInteger(value) || value < 0 || value > 999_999_999_999) {
    throw new RangeError("O valor está fora do intervalo suportado para conversão por extenso.");
  }

  const groups: { value: number; words: string }[] = [];
  const scales = ["", "mil", "milhão", "mil milhões"];
  let remainder = value;
  let scaleIndex = 0;

  while (remainder > 0) {
    const group = remainder % 1000;
    if (group > 0) {
      let words: string;
      if (scaleIndex === 1) {
        words = group === 1 ? "mil" : `${underOneThousand(group)} mil`;
      } else if (scaleIndex === 2) {
        words = group === 1
          ? "um milhão"
          : `${underOneThousand(group)} milhões`;
      } else if (scaleIndex === 3) {
        words = group === 1
          ? scales[scaleIndex]
          : `${underOneThousand(group)} ${scales[scaleIndex]}`;
      } else {
        words = underOneThousand(group);
      }
      groups.unshift({ value: group, words });
    }

    remainder = Math.floor(remainder / 1000);
    scaleIndex += 1;
  }

  return groups
    .map(({ value: group, words }, index) => {
      if (index === 0) return words;
      const isLast = index === groups.length - 1;
      const useConjunction = isLast && (group < 100 || group % 100 === 0);
      return `${useConjunction ? " e " : ", "}${words}`;
    })
    .join("");
}

export function amountInMozambicanMeticais(amount: number): string {
  if (!Number.isFinite(amount)) {
    throw new TypeError("O valor a converter deve ser um número finito.");
  }

  const totalCents = Math.round(Math.abs(amount) * 100);
  if (!Number.isSafeInteger(totalCents)) {
    throw new RangeError("O valor está fora do intervalo suportado para conversão por extenso.");
  }

  const meticais = Math.floor(totalCents / 100);
  const centavos = totalCents % 100;
  const currency = meticais === 1 ? "metical" : "meticais";
  const meticaisText = meticais > 0
    ? `${integerToWords(meticais)} ${currency}`
    : "";
  const centavosText = centavos > 0
    ? `${integerToWords(centavos)} ${centavos === 1 ? "centavo" : "centavos"}`
    : "";
  const valueText = [meticaisText, centavosText].filter(Boolean).join(" e ") || "zero meticais";
  const signedValueText = amount < 0 ? `menos ${valueText}` : valueText;

  return signedValueText.charAt(0).toLocaleUpperCase("pt-MZ") + signedValueText.slice(1);
}
