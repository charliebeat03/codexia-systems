# SEO prerendering and indexability

## What the build does

The production build runs `scripts/prerender-seo.mjs` after Vite. The script creates a static HTML document for every public URL in its route catalogue under `dist/`, including:

- A route-specific title, meta description, canonical URL and Open Graph metadata.
- Spanish-only public routes while English localization remains hidden.
- Organization, WebSite and WebPage JSON-LD entities.
- A meaningful, crawlable heading, introductory copy, section content and ordinary internal links inside the root element.

The React application bundle is still loaded on each generated document. React takes over the root after load, so the existing client-side experience, routing, forms and CRM are not replaced by the static SEO fallback.

The same route catalogue generates `dist/sitemap.xml`. This keeps the sitemap aligned with the HTML documents produced by the build and avoids listing private CRM or account routes.

## Route coverage

The catalogue includes the public Spanish pages, service detail pages, product and project pages, and the three knowledge articles. It intentionally excludes private routes such as `/acceso` and `/panel`.

## Verification

Run:

```sh
pnpm build
pnpm verify
```

After deployment, inspect representative URLs in Search Console using **Test live URL** and confirm that the rendered HTML contains the route-specific H1, canonical, description and JSON-LD. Submit the generated sitemap again if Search Console does not pick up its new contents automatically.

## Search visibility expectations

Prerendering makes route content and metadata available in the initial HTML. It does not guarantee indexing or rankings. Google still decides whether to index each URL and how it ranks based on relevance, quality, duplication, links, reputation and other signals. Brand discovery also benefits from consistent public business profiles and genuine third-party references.


## English localization

English routes are intentionally excluded from the sitemap and redirect to the Spanish home page. The language switch is hidden until all original-site sections and complementary features are fully localized. Re-enable English routes, navigation and reciprocal `hreflang` metadata only after that review is complete.
