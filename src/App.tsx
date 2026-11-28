import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
const HomePage = lazy(() => import('./pages/HomePage'))
const EnglishPage = lazy(() => import('./pages/EnglishPage'))
const InternalPage = lazy(() => import('./pages/InternalPage').then(module => ({ default: module.InternalPage })))
const ContactPage = lazy(() => import('./pages/ContactPage'))
const DetailPage = lazy(() => import('./pages/DetailPage'))
const KnowledgePage = lazy(() => import('./pages/KnowledgePage'))
const FAQPage = lazy(() => import('./pages/FAQPage'))
const SupportPage = lazy(() => import('./pages/SupportPage'))
const EngagementPage = lazy(() => import('./pages/EngagementPage'))
const PortfolioPage = lazy(() => import('./pages/PortfolioPage'))
const QuotePage = lazy(() => import('./pages/QuotePage'))
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'))
const AccessPage = lazy(() => import('./pages/AccessPage'))
const PortalPage = lazy(() => import('./pages/PortalPage'))
const CRMPage = lazy(() => import('./pages/CRMWorkspace'))
import { AuthProvider } from './auth/AuthProvider'
import { SiteFooter, SiteHeader } from './components/SiteShell'
import SectionLoader from './components/SectionLoader'

const pageMeta: Record<string, { title: string; description: string }> = {
  '/en': { title: 'Codexia Systems | We transform processes into solutions', description: 'Custom software, applied AI, digital applications and process automation.' },
  '/en/services': { title: 'Services | Codexia Systems', description: 'Custom software, applied AI, digital applications and process automation.' },
  '/en/products': { title: 'Products | Codexia Systems', description: 'Digital products and platforms by Codexia Systems.' },
  '/en/projects': { title: 'Projects | Codexia Systems', description: 'Explore Codexia Systems projects and solutions.' },
  '/en/about': { title: 'About | Codexia Systems', description: 'Our approach to useful, purposeful technology.' },
  '/en/contact': { title: 'Contact | Codexia Systems', description: 'Tell us about your idea or project.' },
  '/en/resources': { title: 'Knowledge center | Codexia Systems', description: 'Practical guidance for technology decisions.' },
  '/en/faq': { title: 'FAQ | Codexia Systems', description: 'Answers about services, projects and support.' },
  '/en/support': { title: 'Support | Codexia Systems', description: 'Get help with Codexia Systems products and projects.' },
  '/en/how-we-work': { title: 'How we work | Codexia Systems', description: 'From discovery to continuous improvement.' },
  '/en/portfolio': { title: 'Portfolio | Codexia Systems', description: 'Codexia Systems products and work in progress.' },
  '/en/quote': { title: 'Project enquiry | Codexia Systems', description: 'Start a project brief with Codexia Systems.' },
  '/en/privacy': { title: 'Privacy | Codexia Systems', description: 'How Codexia Systems handles enquiry information.' },
  '/': { title: 'Codexia Systems | Transformamos Procesos en Soluciones', description: 'Desarrollo de software, inteligencia artificial, aplicaciones y automatización para resolver necesidades reales.' },
  '/servicios': { title: 'Servicios | Codexia Systems', description: 'Desarrollo de software, inteligencia artificial, aplicaciones digitales y automatización de procesos.' },
  '/productos': { title: 'Productos | Codexia Systems', description: 'Conoce los productos digitales y plataformas que desarrollamos en Codexia Systems.' },
  '/proyectos': { title: 'Proyectos | Codexia Systems', description: 'Explora proyectos y soluciones digitales desarrolladas por Codexia Systems.' },
  '/nosotros': { title: 'Nosotros | Codexia Systems', description: 'Conoce la misión, visión y principios de Codexia Systems.' },
  '/contacto': { title: 'Contacto | Codexia Systems', description: 'Cuéntanos sobre tu idea, proyecto o proceso que quieres mejorar.' },
  '/recursos': { title: 'Centro de conocimiento | Codexia Systems', description: 'Guías y criterios prácticos para planificar productos digitales y tomar decisiones tecnológicas.' },
  '/preguntas-frecuentes': { title: 'Preguntas frecuentes | Codexia Systems', description: 'Respuestas sobre servicios, proyectos, presupuestos, entregas y soporte de Codexia Systems.' },
  '/soporte': { title: 'Centro de soporte | Codexia Systems', description: 'Prepara una consulta de soporte para productos y proyectos de Codexia Systems.' },
  '/contratacion': { title: 'Cómo trabajar con Codexia | Codexia Systems', description: 'Conoce las etapas generales para definir, proponer y desarrollar un proyecto con Codexia Systems.' },
  '/portafolio': { title: 'Portafolio | Codexia Systems', description: 'Conoce proyectos, productos y líneas de trabajo de Codexia Systems, con sus estados claramente identificados.' },
  '/presupuesto': { title: 'Solicitar presupuesto | Codexia Systems', description: 'Prepara una solicitud inicial para conversar sobre tu próximo proyecto digital con Codexia Systems.' },
  '/privacidad': { title: 'Privacidad y datos | Codexia Systems', description: 'Información sobre los datos que se envían mediante los formularios de Codexia Systems y cómo se utilizan.' },
  '/acceso': { title: 'Acceso privado | Codexia Systems', description: 'Acceso privado para clientes y equipo de Codexia Systems.' },
  '/panel': { title: 'Mi espacio | Codexia Systems', description: 'Consulta tus proyectos, avances y documentos en Codexia Systems.' },
  '/panel/crm': { title: 'CRM | Codexia Systems', description: 'Gestión comercial interna de Codexia Systems.' },
  '/servicios/desarrollo-de-software': { title: 'Desarrollo de software a medida | Codexia Systems', description: 'Aplicaciones web, sistemas de gestión y herramientas digitales diseñadas alrededor de los procesos reales de tu negocio.' },
  '/servicios/inteligencia-artificial': { title: 'Inteligencia artificial aplicada | Codexia Systems', description: 'Soluciones de IA para organizar información, asistir tareas y automatizar procesos con supervisión y objetivos claros.' },
  '/servicios/aplicaciones-y-plataformas': { title: 'Aplicaciones y plataformas digitales | Codexia Systems', description: 'Diseño y desarrollo de experiencias web, móviles y PWA accesibles, adaptables y centradas en las personas.' },
  '/servicios/automatizacion-de-procesos': { title: 'Automatización de procesos | Codexia Systems', description: 'Conectamos tareas, datos y herramientas para reducir trabajo repetitivo y mejorar operaciones.' },
  '/productos/world-tree-shop': { title: 'World Tree Shop | Catálogo digital de Codexia Systems', description: 'Conoce World Tree Shop, un catálogo digital con gestión de productos, precios y disponibilidad para facilitar consultas y pedidos.' },
  '/productos/beautyflow': { title: 'BeautyFlow | Plataforma para profesionales de belleza', description: 'Conoce BeautyFlow, una plataforma en desarrollo para la presencia y gestión de profesionales independientes de belleza.' },
  '/productos/soluciones-empresariales': { title: 'Soluciones empresariales a medida | Codexia Systems', description: 'Herramientas de gestión para inventario, ventas, administración y operaciones adaptadas a cada negocio.' },
  '/proyectos/catalogo-world-tree-shop': { title: 'Proyecto World Tree Shop | Codexia Systems', description: 'Proyecto de catálogo digital desarrollado por Codexia Systems, con productos, precios y disponibilidad.' },
  '/proyectos/plataforma-beautyflow': { title: 'Proyecto BeautyFlow | Codexia Systems', description: 'Plataforma en desarrollo para ayudar a profesionales independientes de belleza a gestionar su presencia y servicios.' },
  '/proyectos/soluciones-a-medida': { title: 'Sistemas empresariales a medida | Codexia Systems', description: 'Línea de soluciones de software adaptadas a necesidades operativas y procesos específicos.' },
}

function RouteEffects() {
  const { pathname } = useLocation()
  useEffect(() => {
    const routeParts = pathname.split('/').filter(Boolean)
    const detailSlug = routeParts[routeParts.length - 1] || ''
    const prettySlug = detailSlug.replace(/-/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())
    const isDetail = pathname.split('/').filter(Boolean).length === 2
    const meta = pageMeta[pathname] ?? (isDetail ? { title: `${prettySlug} | Codexia Systems`, description: `Conoce los servicios, productos y proyectos de Codexia Systems relacionados con ${prettySlug.toLowerCase()}.` } : { title: 'Página no encontrada | Codexia Systems', description: 'La página que buscas no está disponible.' })
    document.title = meta.title
    let description = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    if (!description) {
      description = document.createElement('meta')
      description.name = 'description'
      document.head.appendChild(description)
    }
    description.content = meta.description
    const setProperty = (property: string, content: string) => {
      let tag = document.querySelector<HTMLMetaElement>(`meta[property="${property}"]`)
      if (!tag) {
        tag = document.createElement('meta')
        tag.setAttribute('property', property)
        document.head.appendChild(tag)
      }
      tag.content = content
    }
    setProperty('og:title', meta.title)
    setProperty('og:description', meta.description)
    setProperty('og:url', `${window.location.origin}${pathname}`)
    setProperty('og:type', 'website')
    setProperty('og:site_name', 'Codexia Systems')
    setProperty('og:locale', 'es_CU')
    setProperty('og:image', `${window.location.origin}/assets/codexia-social-preview.webp`)
    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]')
    if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; document.head.appendChild(robots) }
    const isPrivateRoute = pathname === '/acceso' || pathname.startsWith('/panel')
    const isNotFoundRoute = !pageMeta[pathname] && !pathname.startsWith('/servicios/') && !pathname.startsWith('/productos/') && !pathname.startsWith('/proyectos/') && !pathname.startsWith('/recursos/') && pathname !== '/'
    robots.content = isPrivateRoute || isNotFoundRoute ? 'noindex, nofollow' : 'index, follow'
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!canonical) {
      canonical = document.createElement('link')
      canonical.rel = 'canonical'
      document.head.appendChild(canonical)
    }
    canonical.href = `https://codexiasystems.dpdns.org${pathname === '/' ? '/' : pathname}`
    document.querySelectorAll('link[rel="alternate"][hreflang]').forEach(node => node.remove())
    const enToEs: Record<string,string> = {
      '/en':'/','/en/services':'/servicios','/en/products':'/productos','/en/projects':'/proyectos','/en/about':'/nosotros',
      '/en/contact':'/contacto','/en/resources':'/recursos','/en/faq':'/preguntas-frecuentes','/en/support':'/soporte',
      '/en/how-we-work':'/contratacion','/en/portfolio':'/portafolio','/en/quote':'/presupuesto','/en/privacy':'/privacidad'
    }
    const englishPath = pathname.startsWith('/en') ? pathname : Object.entries(enToEs).find(([,es])=>es===pathname)?.[0] || ''
    const spanishPath = pathname.startsWith('/en') ? enToEs[pathname] || '' : pathname
    if (englishPath && spanishPath && pageMeta[englishPath] && pageMeta[spanishPath]) {
      for (const [lang, path] of [['en', englishPath], ['es', spanishPath], ['x-default', spanishPath]] as const) {
        const alternate = document.createElement('link'); alternate.rel = 'alternate'; alternate.hreflang = lang; alternate.href = `https://codexiasystems.dpdns.org${path}`; document.head.appendChild(alternate)
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname])
  return null
}

function NotFound() {
  return <><SiteHeader/><main id="contenido" className="section-wrap not-found"><div className="section-kicker">404 / PÁGINA NO ENCONTRADA</div><h1 className="internal-title">Esta ruta todavía no existe.</h1><p className="internal-intro">Puede que el enlace haya cambiado o que la dirección esté escrita incorrectamente.</p><Link className="button button-primary" to="/">Volver al inicio</Link></main><SiteFooter/></>
}

function AppRoutes() {
  return <><RouteEffects /><Suspense fallback={<SectionLoader />}><Routes>\n    <Route path="/en/*" element={<EnglishPage />} />
    <Route path="/" element={<HomePage />} />
    <Route path="/servicios" element={<InternalPage page="servicios" />} />
    <Route path="/productos" element={<InternalPage page="productos" />} />
    <Route path="/proyectos" element={<InternalPage page="proyectos" />} />
    <Route path="/nosotros" element={<InternalPage page="nosotros" />} />
    <Route path="/contacto" element={<ContactPage />} />
    <Route path="/recursos" element={<KnowledgePage />} />
    <Route path="/recursos/:slug" element={<KnowledgePage />} />
    <Route path="/preguntas-frecuentes" element={<FAQPage />} />
    <Route path="/soporte" element={<SupportPage />} />
    <Route path="/contratacion" element={<EngagementPage />} />
    <Route path="/portafolio" element={<PortfolioPage />} />
    <Route path="/presupuesto" element={<QuotePage />} />
    <Route path="/privacidad" element={<PrivacyPage />} />
    <Route path="/acceso" element={<AccessPage />} />
    <Route path="/panel/crm" element={<CRMPage />} />
    <Route path="/panel" element={<PortalPage />} />
    <Route path="/servicios/:slug" element={<DetailPage />} />
    <Route path="/productos/:slug" element={<DetailPage />} />
    <Route path="/proyectos/:slug" element={<DetailPage />} />
    <Route path="*" element={<NotFound />} />
  </Routes></Suspense></>
}

export default function App() {
  return <BrowserRouter><AuthProvider><AppRoutes /></AuthProvider></BrowserRouter>
}
