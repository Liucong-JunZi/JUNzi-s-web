import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../hooks/usePageMeta';
import '../i18n';
import { useEffect, useRef } from 'react';
import { MotionLink as Link } from '../components/MotionLink';
import { Button } from '../components/ui/button';
import { ArrowRight, ArrowUpRight, Briefcase, FileText, User } from 'lucide-react';
import portrait from '../assets/portrait.webp';

const sections = [
  { path: '/blog', icon: FileText, title: 'home.blogTitle', description: 'home.blogDescription', action: 'home.readArticles' },
  { path: '/portfolio', icon: Briefcase, title: 'home.portfolioTitle', description: 'home.portfolioDescription', action: 'home.viewProjects' },
  { path: '/resume', icon: User, title: 'home.resumeTitle', description: 'home.resumeDescription', action: 'home.viewResume' },
] as const;

export function Home() {
  const { t } = useTranslation();
  usePageMeta({ title: 'JUNzi · Liu Cong', canonical: 'https://junziliucong.online/' });

  const home = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = home.current;
    if (!page) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let dispose: (() => void) | undefined;
    let closed = false;
    const sync = async () => {
      dispose?.();
      dispose = undefined;
      if (import.meta.env.SSR || reduced.matches) return;
      const motion = await import('../lib/homeMotion').catch(() => null);
      if (!motion) return;
      const { animateHome } = motion;
      if (!closed && !reduced.matches && !dispose) dispose = animateHome(page);
    };
    void sync();
    reduced.addEventListener('change', sync);
    return () => {
      closed = true;
      reduced.removeEventListener('change', sync);
      dispose?.();
    };
  }, []);

  return (
    <div ref={home} className="container mx-auto px-4 pb-12" data-display-headings>
      <section className="home-hero">
        <div className="home-portrait">
          <img src={portrait} width="761" height="782" alt="" fetchPriority="high" />
        </div>
        <h1 className="home-hero-title">
          {t('home.welcome')}
          <svg aria-hidden="true" className="signature" viewBox="0 0 320 30" fill="none">
            <path pathLength="1" d="M5 21C87 9 241 -2 288 8C324 16 179 13 201 22Q220 29 306 14" />
            <path className="signature-star" d="M307 3L309 12L318 14L309 16L307 25L305 16L296 14L305 12Z" />
          </svg>
        </h1>
        <p className="home-intro text-lg md:text-xl mb-8 max-w-2xl mx-auto">
          {t('home.heroDescription')}
        </p>
        <div className="home-actions flex flex-wrap gap-3">
          <Button asChild size="lg" data-testid="home-blog-cta">
            <Link to="/blog">{t('home.readBlog')} <ArrowRight size={16} aria-hidden="true" /></Link>
          </Button>
          <Button asChild variant="outline" size="lg" data-testid="home-portfolio-cta">
            <Link to="/portfolio">{t('home.viewPortfolio')}</Link>
          </Button>
        </div>
      </section>

      <section className="home-cards grid md:grid-cols-3 mb-12">
        {sections.map(({ path, icon: Icon, title, description, action }, index) => (
          <div key={path}>
            <Link to={path} className="home-entry" data-testid={path === '/resume' ? 'home-resume-cta' : undefined}>
              <span className="home-entry-label" aria-hidden="true"><Icon size={20} /> 0{index + 1}</span>
              <h2>{t(title)}</h2>
              <p>{t(description)}</p>
              <span className="home-entry-action">{t(action)} <ArrowUpRight size={16} aria-hidden="true" /></span>
            </Link>
          </div>
        ))}
      </section>
    </div>
  );
}
