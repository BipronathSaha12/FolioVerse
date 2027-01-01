import { useEffect } from 'react';

const DEFAULT_SITE_NAME = 'FolioVerse';
const DEFAULT_IMAGE = 'https://folio-verse-three.vercel.app/favicon.svg';

function upsertMetaTag(attrName, attrValue, content) {
  if (!attrValue) return;
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!content) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href) {
  if (!href) return;
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export const SeoHead = ({
  title,
  description,
  canonicalPath = '/',
  robots = 'index, follow, max-image-preview:large',
  ogType = 'website',
  image = DEFAULT_IMAGE,
  bookMeta = null,
  jsonLd = null,
}) => {
  useEffect(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://folio-verse-three.vercel.app';

    const cleanCanonical = canonicalPath.startsWith('http')
      ? canonicalPath
      : `${origin}${canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`}`;

    const fullTitle = title || 'FolioVerse | Literary Bookshop & Digital Catalog';
    const metaDesc =
      description ||
      'Discover curated editions across Literature, Science, Technology, Fiction, and Music at FolioVerse Digital Bookshop with live stock and fast checkout.';

    document.title = fullTitle;
    upsertCanonicalLink(cleanCanonical);
    upsertMetaTag('name', 'description', metaDesc);
    upsertMetaTag('name', 'robots', robots);

    // Open Graph
    upsertMetaTag('property', 'og:site_name', DEFAULT_SITE_NAME);
    upsertMetaTag('property', 'og:type', ogType);
    upsertMetaTag('property', 'og:title', fullTitle);
    upsertMetaTag('property', 'og:description', metaDesc);
    upsertMetaTag('property', 'og:url', cleanCanonical);
    upsertMetaTag('property', 'og:image', image || DEFAULT_IMAGE);

    if (ogType === 'book' && bookMeta) {
      upsertMetaTag('property', 'book:isbn', bookMeta.isbn || '');
      upsertMetaTag('property', 'book:author', bookMeta.author || '');
      upsertMetaTag('property', 'book:release_date', bookMeta.published_date || '');
    } else {
      upsertMetaTag('property', 'book:isbn', '');
      upsertMetaTag('property', 'book:author', '');
      upsertMetaTag('property', 'book:release_date', '');
    }

    // Twitter Card
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', fullTitle);
    upsertMetaTag('name', 'twitter:description', metaDesc);
    upsertMetaTag('name', 'twitter:image', image || DEFAULT_IMAGE);

    // Structured Data (Schema.org JSON-LD)
    const existingScripts = document.head.querySelectorAll('script[data-folioverse-seo="true"]');
    existingScripts.forEach((s) => s.remove());

    if (jsonLd) {
      const blocks = Array.isArray(jsonLd) ? jsonLd : [jsonLd];
      blocks.filter(Boolean).forEach((schemaObj) => {
        const script = document.createElement('script');
        script.type = 'application/ld+json';
        script.setAttribute('data-folioverse-seo', 'true');
        script.textContent = JSON.stringify(schemaObj);
        document.head.appendChild(script);
      });
    }
  }, [title, description, canonicalPath, robots, ogType, image, bookMeta, jsonLd]);

  return null;
};
