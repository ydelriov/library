import type { ConfigContext, ExpoConfig } from 'expo/config';

const GOOGLE_PLUGIN = '@react-native-google-signin/google-signin';
const GOOGLE_CLIENT_SUFFIX = '.apps.googleusercontent.com';

/**
 * iOS needs the reversed iOS client ID as a URL scheme:
 * `123-abc.apps.googleusercontent.com` -> `com.googleusercontent.apps.123-abc`.
 */
function toIosUrlScheme(iosClientId: string): string {
  const id = iosClientId.endsWith(GOOGLE_CLIENT_SUFFIX)
    ? iosClientId.slice(0, -GOOGLE_CLIENT_SUFFIX.length)
    : iosClientId;
  return `com.googleusercontent.apps.${id}`;
}

// Extends app.json. The Google Sign-In plugin is only added when the iOS client ID exists:
// without options it would expect Firebase config files, which this project does not use.
export default ({ config }: ConfigContext): ExpoConfig => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const plugins = (config.plugins ?? []).filter(
    (plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) !== GOOGLE_PLUGIN,
  );
  if (iosClientId) {
    plugins.push([GOOGLE_PLUGIN, { iosUrlScheme: toIosUrlScheme(iosClientId) }]);
  }

  // Web published under a sub-path (GitHub Pages: /library). Empty for Cloudflare Pages and native.
  const baseUrl = process.env.EXPO_PUBLIC_BASE_URL;

  return {
    ...config,
    name: config.name ?? 'Biblioteca',
    slug: config.slug ?? 'library',
    plugins,
    experiments: baseUrl ? { ...config.experiments, baseUrl } : config.experiments,
  };
};
