import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Platform } from 'react-native';

/**
 * Web: the document title of the focused screen («Biblioteca · Readi»), so a screen reader and
 * the browser history name the page. Tabs stay mounted, so the title follows focus, not mounting.
 */
export function useDocumentTitle(title: string): void {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.title = title;
    }, [title]),
  );
}
