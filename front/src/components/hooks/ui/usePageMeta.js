import { useEffect } from 'react';

export const SITE_URL = 'https://minutesmap.com';

// While one page gives way to the next, both are mounted; the newest one's applies.
const pages = [];
let defaults = null;

function apply() {
  const descriptionTag = document.querySelector('meta[name="description"]');
  if (pages.length && !defaults) {
    defaults = {
      title: document.title,
      description: descriptionTag?.getAttribute('content') ?? null,
    };
  }
  const page = pages.at(-1) || defaults;
  if (!page) return;
  document.title = page.title;
  if (page.description !== null) descriptionTag?.setAttribute('content', page.description);

  let canonical = document.querySelector('link[rel="canonical"]');
  if (!page.url) {
    canonical?.remove();
    defaults = null;
    return;
  }
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }
  canonical.href = page.url;
}

/**
 * Gives a page its own title, description and canonical link, which search engines read
 * after running the app. Without one, the page keeps the site's defaults from index.html.
 */
export function usePageMeta(page) {
  const { title, description, url } = page || {};
  useEffect(() => {
    if (!title) return undefined;
    const entry = { title, description, url };
    pages.push(entry);
    apply();
    return () => {
      pages.splice(pages.indexOf(entry), 1);
      apply();
    };
  }, [title, description, url]);
}
