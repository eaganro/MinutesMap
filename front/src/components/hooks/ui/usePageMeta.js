import { useEffect } from 'react';

export const SITE_URL = 'https://minutesmap.com';

/**
 * Gives a page its own title, description and canonical link, which search engines read
 * after running the app. Without one, the page keeps the site's defaults from index.html.
 */
export function usePageMeta(page) {
  const { title, description, url } = page || {};
  useEffect(() => {
    if (!title) return undefined;

    const descriptionTag = document.querySelector('meta[name="description"]');
    const previousTitle = document.title;
    const previousDescription = descriptionTag?.getAttribute('content') ?? null;
    document.title = title;
    descriptionTag?.setAttribute('content', description);

    const canonical = document.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = url;
    document.head.appendChild(canonical);

    return () => {
      document.title = previousTitle;
      if (descriptionTag && previousDescription !== null) {
        descriptionTag.setAttribute('content', previousDescription);
      }
      canonical.remove();
    };
  }, [title, description, url]);
}
