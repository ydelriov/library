/**
 * The Android Apple sign-in returns through `library://auth-callback?code=…`. expo-web-browser
 * consumes that link to finish the flow (src/data/auth/apple.ts); Expo Router must not try to open
 * it as a screen, so it is sent to the root and the session guard decides where the Reader lands.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return /^(library:\/\/|\/)?\/?auth-callback(?=[/?#]|$)/.test(path) ? '/' : path;
}
