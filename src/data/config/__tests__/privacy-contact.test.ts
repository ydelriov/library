import { getPrivacyContactEmail, privacyContactMailto } from '../privacy-contact';

const saved = process.env.EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL;

afterEach(() => {
  if (saved === undefined) delete process.env.EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL;
  else process.env.EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL = saved;
});

describe('getPrivacyContactEmail', () => {
  it('returns the configured email, trimmed', () => {
    process.env.EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL = ' privacidad@example.com ';
    expect(getPrivacyContactEmail()).toBe('privacidad@example.com');
  });

  it.each([undefined, '', '   ', 'no-es-un-correo', 'a@b', 'a b@example.com', 'x@example.com?subject=hi'])(
    'returns null for %p',
    (value) => {
      if (value === undefined) delete process.env.EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL;
      else process.env.EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL = value;
      expect(getPrivacyContactEmail()).toBeNull();
    },
  );
});

describe('privacyContactMailto', () => {
  it('builds a mailto link', () => {
    expect(privacyContactMailto('privacidad@example.com')).toBe('mailto:privacidad@example.com');
  });
});
