/** Digits only, for wa.me / tel: links. 10-digit numbers get `defaultCountryCode` (e.g. "91") prefixed. */
export function phoneDigits(phone: string | null | undefined, defaultCountryCode = ''): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length === 10 && defaultCountryCode) return defaultCountryCode + digits;
  return digits;
}

/** Click-to-chat link. Without a phone the user picks the chat (share). */
export function whatsappLink(phone: string | null | undefined, text?: string, defaultCountryCode = ''): string {
  const digits = phoneDigits(phone, defaultCountryCode);
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${digits}${query}`;
}

export function telLink(phone: string | null | undefined): string {
  const p = (phone ?? '').trim();
  return `tel:${p.startsWith('+') ? '+' : ''}${p.replace(/\D/g, '')}`;
}

/** Country calling code to assume for 10-digit local numbers, by business currency. */
export function countryCodeForCurrency(currency: string | null | undefined): string {
  return currency === 'INR' ? '91' : '';
}
