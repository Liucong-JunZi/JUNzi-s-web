import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function animateHome(page: HTMLElement) {
  const scene = gsap.context(() => {
    // Follow native scroll position without intercepting input or adding inertia.
    gsap.to('.home-hero-title', {
      yPercent: -35, ease: 'none',
      scrollTrigger: { trigger: page, start: 'top top', end: '+=400', scrub: true },
    });
    const cards = page.querySelectorAll<HTMLElement>('.home-cards > div');
    cards.forEach((card, index) => {
      gsap.from(card, {
        y: 36, rotate: (index - 1) * 1.6, opacity: 0.55,
        delay: index * 0.085, duration: 0.68, ease: 'power3.out', clearProps: 'transform,opacity',
        scrollTrigger: { trigger: card, start: 'top 96%', once: true },
      });
    });
  }, page);
  return () => scene.revert();
}
