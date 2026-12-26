/** State codes as printed at the start of a GSTIN. */
export const GST_STATES: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
};

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SHAPE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** The last character, calculated from the first fourteen. */
export function gstinCheckDigit(first14: string): string {
  const sum = [...first14].reduce((total, c, i) => {
    const n = ALPHABET.indexOf(c) * (i % 2 ? 2 : 1);
    return total + Math.floor(n / 36) + (n % 36);
  }, 0);
  return ALPHABET[(36 - (sum % 36)) % 36]!;
}
/**
 * Whether the number is formed correctly: shape, state code and check digit. It says nothing about whether the
 * registration exists or is active; only the GST portal knows that.
 */
export const isGstin = (v: string) =>
  SHAPE.test(v) && v.slice(0, 2) in GST_STATES && gstinCheckDigit(v.slice(0, 14)) === v[14];

const AS_DIGIT: Record<string, string> = {
  O: '0',
  Q: '0',
  D: '0',
  I: '1',
  L: '1',
  Z: '2',
  S: '5',
  B: '8',
  G: '6',
};
const AS_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '8': 'B', '6': 'G' };
/** Undoes the usual mix-ups of a scan (O and 0, I and 1), but only when the check digit then confirms the result. */
export function repairGstin(v: string): string | null {
  const text = v.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (text.length === 16) {
    // One character too many: right only when leaving one out gives exactly one valid number, with nothing else changed.
    const found = new Set([...text].map((_, i) => text.slice(0, i) + text.slice(i + 1)).filter(isGstin));
    return found.size === 1 ? [...found][0]! : null;
  }
  if (text.length !== 15) return null;
  if (isGstin(text)) return text;
  const fixed = [...text]
    .map((c, i) =>
      i < 2 || (i > 6 && i < 11)
        ? (AS_DIGIT[c] ?? c)
        : (i > 1 && i < 7) || i === 11 || i === 13
          ? i === 13
            ? 'Z'
            : (AS_LETTER[c] ?? c)
          : c,
    )
    .join('');
  if (isGstin(fixed)) return fixed;
  // The entity number and the check digit can be a digit or a letter, so both readings are tried.
  for (const twelve of new Set([fixed[12]!, AS_DIGIT[fixed[12]!] ?? '', AS_LETTER[fixed[12]!] ?? '']))
    for (const last of new Set([fixed[14]!, AS_DIGIT[fixed[14]!] ?? '', AS_LETTER[fixed[14]!] ?? ''])) {
      const candidate = `${fixed.slice(0, 12)}${twelve}Z${last}`;
      if (isGstin(candidate)) return candidate;
    }
  return null;
}

/** "Maharashtra (27)", "27-Maharashtra" or "maharashtra" becomes "27". */
export function stateCode(text: string): string | null {
  const plain = text
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const byName = Object.entries(GST_STATES).find(([, name]) => plain.includes(name.toLowerCase()));
  if (byName) return byName[0];
  const code = /(?:^| )(\d{2})(?: |$)/.exec(plain)?.[1];
  return code && code in GST_STATES ? code : null;
}
