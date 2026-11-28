# SEO strategy — Codexia Systems

## Business and audience
- Markets: Cuba and international clients.
- Languages: Spanish and English.
- Brand promise: “Transformamos Procesos en Soluciones” / “Turning Processes into Solutions”.
- Primary domain: https://codexiasystems.dpdns.org/

## Positioning
Build search visibility around the company name and the services it actually provides. Prioritize qualified searches rather than broad, unsupported claims:
- Spanish: desarrollo de software a medida, aplicaciones web, sistemas de gestión, automatización de procesos, inteligencia artificial aplicada.
- English: custom software development, web applications, business management systems, workflow automation, applied AI solutions.
- Cuba-facing pages should explain realistic delivery, communication, scope and support without implying payment or service options that are not offered.
- International-facing pages should describe deliverables, project process, scope and contact path clearly. Do not claim global offices, certifications, client logos or market presence without evidence.

## Technical foundation implemented in this change
- Add WebSite and Organization JSON-LD entities with stable @id references.
- Add site-name and social sharing metadata.
- Declare the preferred production canonical host rather than deriving canonical URLs from Preview deployment origins.
- Give important service, product and project detail routes distinct titles and descriptions.
- Mark private routes and unknown routes noindex.
- Add a 48px favicon declaration alongside the existing 64px icon.

## Bilingual rollout (next phase)
Do not emit hreflang until equivalent, fully translated English URLs exist and are reachable.
Recommended URL structure:
- Spanish default: / and existing Spanish routes.
- English: /en/, /en/services/, /en/services/custom-software-development, /en/services/applied-artificial-intelligence, /en/services/web-applications-and-platforms, /en/services/workflow-automation, /en/products/..., /en/projects/..., /en/about, /en/contact, /en/resources/....
For every translated pair:
1. Use a separate crawlable URL and fully translated main content, not only translated navigation.
2. Add reciprocal hreflang=es and hreflang=en links including self-reference; add x-default to the language chooser or Spanish default.
3. Keep a self-referencing canonical on each language URL. Do not canonicalize English pages to Spanish pages.
4. Include both language URLs in the sitemap and optionally annotate sitemap entries with reciprocal xhtml:link values. Use either HTML annotations or sitemap annotations as the single maintained source of truth.
5. Provide a visible language switcher. Do not force redirects based on IP or browser language.
6. Translate titles, descriptions, headings, body copy, image alt text, forms, validation messages, and navigation.
7. Use lang=es and lang=en on the respective documents.

## Content and authority roadmap
1. Create original, useful service pages with concrete scope, deliverables, process, FAQs and calls to action.
2. Publish practical guides answering customer questions. Each guide should be written from genuine expertise and avoid keyword stuffing.
3. Maintain consistent company name, logo, slogan and contact details across the site and official profiles.
4. Create official social/company profiles only where Codexia can actively maintain them; add verified profile URLs to sameAs only after they exist.
5. Seek relevant, legitimate mentions and links from partners, clients (with permission), developer communities and business directories. Never buy links or manufacture reviews.
6. Track Search Console queries, indexed pages, impressions, clicks and conversions. Compare Spanish and English pages separately.

## Measurement
- Search Console: submit sitemap; inspect important URLs; monitor Page indexing and Core Web Vitals.
- Analytics: measure contact submissions and qualified leads, respecting privacy and consent requirements.
- Monthly: review queries with impressions but low CTR, pages with impressions but no conversions, and discovered URLs that remain unindexed.

## Important limitations
- Indexing does not guarantee ranking or display for a brand query.
- Structured data helps search engines understand the organization and site but does not guarantee a knowledge panel or rich result.
- The current domain is a subdomain of dpdns.org; do not claim it provides the same brand trust or control as a dedicated custom domain. Consider a Codexia-owned domain when feasible, without disrupting the current domain.
- The World Tree Shop subdomain is a separate host for crawling and Search Console reporting. Its pages need their own crawlability, canonical and sitemap checks; adding the shop's URLs to the main sitemap is not a substitute for checking the shop itself.