import { Redirect } from 'expo-router';

/** Old address of Perfil (Épica 1): Perfil is now a tab at `/perfil`. */
export default function ProfileRedirect() {
  return <Redirect href="/perfil" />;
}
