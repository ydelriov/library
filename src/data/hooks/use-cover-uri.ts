import { useEffect, useState } from 'react';

import { cachedSignedCover, signedCover } from '../media/cover-source';
import { coverObjectOf } from '../media/covers';

/**
 * The URL to show for a Libro's cover: as it is for the Catálogo's images (https) and covers kept
 * on the device (`data:` of a Libro created by hand); for an uploaded cover in the private `covers`
 * bucket (Historia 2.9), a signed URL (null while it is asked, or when it cannot be signed: the
 * text cover is drawn). The root layout gives it to every Portada (src/ui/Cover.tsx).
 */
export function useCoverUri(uri: string | null): string | null {
  const object = coverObjectOf(uri);
  const [resolved, setResolved] = useState<{ object: string; url: string | null } | null>(() =>
    object ? { object, url: cachedSignedCover(object) } : null,
  );
  useEffect(() => {
    if (!object) return;
    let live = true;
    void signedCover(object).then((url) => {
      if (live) setResolved({ object, url });
    });
    return () => {
      live = false;
    };
  }, [object]);
  if (!object) return uri;
  return resolved?.object === object ? resolved.url : cachedSignedCover(object);
}
