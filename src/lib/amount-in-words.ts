const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (!h) return twoDigits(rem);
  return rem ? `${ONES[h]} Hundred ${twoDigits(rem)}` : `${ONES[h]} Hundred`;
}

export function numberToIndianRupeesWords(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "Rupees Zero Only";

  const whole = Math.floor(amount);
  const paise = Math.round((amount - whole) * 100);

  const parts: string[] = [];
  let rem = whole;

  const crore = Math.floor(rem / 10_000_000);
  rem %= 10_000_000;
  if (crore > 0) parts.push(`${twoDigits(crore)} Crore`);

  const lakh = Math.floor(rem / 100_000);
  rem %= 100_000;
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);

  const thousand = Math.floor(rem / 1000);
  rem %= 1000;
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);

  if (rem > 0) parts.push(threeDigits(rem));

  const mainText = parts.length ? parts.join(" ") : "Zero";
  if (paise > 0) {
    return `Rupees ${mainText} and ${twoDigits(paise)} Paise Only`;
  }
  return `Rupees ${mainText} Only`;
}
