import { useEffect, useState } from 'react';

import { cachedSignedCover, signedCover, signedCoverRenewsAt } from '../media/cover-source';
import { coverObjectOf } from '../media/covers';

/**
 * The URL to show for a Libro's cover: as it is for the Catálogo's images (https) and covers kept
 * on the device (`data:` of a Libro created by hand); for an uploaded cover in the private `covers`
 * bucket (Historia 2.9), a signed URL (null while it is asked, or when it cannot be signed: the
 * text cover is drawn), signed again before it expires. The root layout gives it to every Portada
 * (src/ui/Cover.tsx).
 */
export function useCoverUri(uri: string | null): string | null {
  const object = coverObjectOf(uri);
  const [resolved, setResolved] = useState<{ object: string; url: string | null } | null>(() =>
    object ? { object, url: cachedSignedCover(object) } : null,
  );
  // Bumped when the signed URL is about to expire: the effect asks for a new one.
  const [renewals, setRenewals] = useState(0);
  useEffect(() => {
    if (!object) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void signedCover(object).then((url) => {
      if (!live) return;
      setResolved({ object, url });
      const renewsAt = url ? signedCoverRenewsAt(object) : null;
      if (renewsAt !== null) {
        timer = setTimeout(() => setRenewals((count) => count + 1), Math.max(0, renewsAt - Date.now()) + 1);
      }
    });
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [object, renewals]);
  if (!object) return uri;
  return resolved?.object === object ? resolved.url : cachedSignedCover(object);
}
