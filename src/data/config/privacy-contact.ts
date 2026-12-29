/**
 * Contact email for privacy questions and claims (Ley 1581), set with
 * EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL. Null when it is missing or does not look like an email: the UI
 * then says that the contact is still to be defined.
 */
export function getPrivacyContactEmail(): string | null {
  // Read with the full name so Expo inlines it in the bundle.
  const value = process.env.EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL?.trim();
  if (!value) return null;
  // A plain address only: nothing that could add headers or parameters to the mailto: link.
  return /^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(value) ? value : null;
}

/** `mailto:` link for the contact email. */
export function privacyContactMailto(email: string): string {
  return `mailto:${email}`;
}
