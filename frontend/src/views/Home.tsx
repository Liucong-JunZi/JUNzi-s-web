import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../hooks/usePageMeta';
import '../i18n';
import { useEffect, useRef } from 'react';
import { MotionLink as Link } from '../components/MotionLink';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { FileText, Briefcase, User } from 'lucide-react';
import portrait from '../assets/half-face.svg';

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
        <picture className="home-portrait">
          <source media="(prefers-reduced-motion: reduce)" srcSet={`${portrait}#still`} />
          <img src={portrait} width="800" height="680" alt="" />
        </picture>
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
            <Link to="/blog">{t('home.readBlog')}</Link>
          </Button>
          <Button asChild variant="outline" size="lg" data-testid="home-portfolio-cta">
            <Link to="/portfolio">{t('home.viewPortfolio')}</Link>
          </Button>
        </div>
      </section>

      {/* Features Section */}
      <section className="home-cards grid grid-cols-1 md:grid-cols-3 gap-6 mb-16">
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader>
            <FileText className="h-12 w-12 mb-4 text-primary" />
            <CardTitle>{t('home.blogTitle')}</CardTitle>
            <CardDescription>
              {t('home.blogDescription')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="ghost" className="w-full">
              <Link to="/blog">{t('home.readArticles')}</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader>
            <Briefcase className="h-12 w-12 mb-4 text-primary" />
            <CardTitle>{t('home.portfolioTitle')}</CardTitle>
            <CardDescription>
              {t('home.portfolioDescription')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="ghost" className="w-full">
              <Link to="/portfolio">{t('home.viewProjects')}</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader>
            <User className="h-12 w-12 mb-4 text-primary" />
            <CardTitle>{t('home.resumeTitle')}</CardTitle>
            <CardDescription>
              {t('home.resumeDescription')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="ghost" className="w-full" data-testid="home-resume-cta">
              <Link to="/resume">{t('home.viewResume')}</Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
