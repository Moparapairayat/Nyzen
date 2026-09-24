'use client';

import { useEffect } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';

/**
 * The page's scroll story, all in one place. Everywhere: smooth scrolling, the kinetic ribbons and
 * section titles lighting up word by word. On wide screens: the hero phone taking the stage, dark
 * sections opening out to full width, the card deck fanning out, the security shield landing, and
 * the footer revealed from behind the page. Anyone who asks for less motion gets the page still.
 */
export function ScrollFx() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    gsap.registerPlugin(ScrollTrigger, SplitText);

    // Smooth scrolling, driven by GSAP's clock so pinned sections stay in step.
    const lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1 });
    lenis.on('scroll', ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    // In-page links glide instead of jumping, and stop just under the floating header.
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[href*="#"]') as HTMLAnchorElement | null;
      if (!link) return;
      const url = new URL(link.href, window.location.href);
      if (url.pathname !== window.location.pathname || !url.hash) return;
      const target = url.hash === '#top' ? 0 : document.querySelector(url.hash);
      if (target === null) return;
      event.preventDefault();
      lenis.scrollTo(target as HTMLElement | number, { offset: -84, duration: 1.2 });
      history.replaceState(null, '', url.hash);
    };
    document.addEventListener('click', onClick);

    const media = gsap.matchMedia();

    // Every screen size: the kinetic ribbons slide against each other, and section titles light
    // up word by word as they are read.
    media.add('(min-width: 0px)', () => {
      gsap.fromTo(
        '.kinetic-words',
        { xPercent: 0 },
        {
          xPercent: -28,
          ease: 'none',
          scrollTrigger: { trigger: '.kinetic', start: 'top bottom', end: 'bottom top', scrub: 0.6 },
        },
      );
      gsap.fromTo(
        '.kinetic-facts',
        { xPercent: -30 },
        {
          xPercent: -6,
          ease: 'none',
          scrollTrigger: { trigger: '.kinetic', start: 'top bottom', end: 'bottom top', scrub: 0.6 },
        },
      );

      gsap.utils.toArray<HTMLElement>('.section-title').forEach((title) => {
        const split = SplitText.create(title, { type: 'words', wordsClass: 'st-word' });
        gsap.fromTo(
          split.words,
          { opacity: 0.16 },
          {
            opacity: 1,
            stagger: 0.08,
            ease: 'none',
            scrollTrigger: { trigger: title, start: 'top 88%', end: 'top 52%', scrub: true },
          },
        );
      });
    });

    media.add('(min-width: 1081px)', () => {
      // Hero: the phone takes the stage while everything around it clears away.
      const phone = document.querySelector<HTMLElement>('.hero .phone-stage');
      const hero = gsap.timeline({
        scrollTrigger: {
          trigger: '.hero',
          start: 'top top',
          end: '+=110%',
          scrub: 1,
          pin: true,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
      });
      hero
        .to('.hero-copy', { y: -80, opacity: 0, ease: 'none' }, 0)
        .to('.hero-stores, .scroll-cue', { y: 40, opacity: 0, ease: 'none' }, 0)
        .to(
          phone,
          {
            x: () => {
              if (!phone) return 0;
              const rect = phone.getBoundingClientRect();
              return window.innerWidth / 2 - (rect.left + rect.width / 2);
            },
            scale: 1.12,
            ease: 'none',
          },
          0,
        )
        .to('.hero .orbit-wrap', { scale: 1.7, opacity: 0, ease: 'none' }, 0)
        .to('.note-in .float-note', { x: -260, y: -140, opacity: 0, ease: 'none' }, 0)
        .to('.note-convert .float-note', { x: -320, y: 60, opacity: 0, ease: 'none' }, 0)
        .to('.note-card .float-note', { x: 260, y: 160, opacity: 0, ease: 'none' }, 0)
        .to('.hero .float-card-face', { x: 320, y: -180, rotation: 40, opacity: 0, ease: 'none' }, 0);

      // Cards: the big card straightens up and the deck behind it fans out.
      const fan = [
        { x: -150, y: 36, rotation: -18 },
        { x: -76, y: 12, rotation: -9 },
        { x: 76, y: 12, rotation: 9 },
        { x: 150, y: 36, rotation: 18 },
      ];
      const cards = gsap.timeline({
        scrollTrigger: { trigger: '#cards', start: 'top 75%', end: 'center 55%', scrub: 1.2 },
      });
      cards.fromTo(
        '#cards .card-tilt',
        { rotation: -14, y: 140, scale: 0.86 },
        { rotation: 0, y: 0, scale: 1, ease: 'power2.out' },
        0,
      );
      gsap.utils.toArray<HTMLElement>('#cards .deck-card').forEach((card, index) => {
        cards.fromTo(
          card,
          { x: 0, y: 60, rotation: 0, scale: 0.72, opacity: 0 },
          { ...fan[index % fan.length], scale: 0.78, opacity: 0.85, ease: 'power2.out' },
          0.1 + index * 0.05,
        );
      });

      // Security: the shield swings in from far away and settles; at rest it approves.
      gsap.fromTo(
        '.security .security-shield',
        { scale: 2.8, rotation: -24, y: '45%', opacity: 0 },
        {
          scale: 1,
          rotation: 0,
          y: '0%',
          opacity: 1,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: '.security',
            start: 'top 85%',
            end: 'top 25%',
            scrub: 1.2,
            onUpdate: (self) =>
              document.querySelector('.security-shield')?.classList.toggle('is-approved', self.progress > 0.96),
          },
        },
      );

      // Dark sections open out from a rounded window to the full width as they arrive.
      gsap.utils.toArray<HTMLElement>('#cards, .security, .contact-section').forEach((section) => {
        gsap.fromTo(
          section,
          { clipPath: 'inset(0% 3.5% 0% 3.5% round 48px)' },
          {
            clipPath: 'inset(0% 0% 0% 0% round 0px)',
            ease: 'none',
            scrollTrigger: { trigger: section, start: 'top bottom', end: 'top 35%', scrub: true },
          },
        );
      });

      // Footer: the page lifts away to show the footer waiting underneath.
      const footer = document.querySelector<HTMLElement>('.footer');
      const content = document.querySelector<HTMLElement>('.page-content');
      const fits = footer && content && footer.offsetHeight < window.innerHeight * 0.9;
      if (fits && footer && content) {
        document.documentElement.classList.add('footer-reveal');
        const setHeight = () => content.style.setProperty('--footer-h', `${footer.offsetHeight}px`);
        setHeight();
        gsap.fromTo(
          '.footer-giant',
          { yPercent: 40, opacity: 0.3 },
          {
            yPercent: 0,
            opacity: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: content,
              start: 'bottom bottom',
              end: () => `bottom bottom-=${footer.offsetHeight}`,
              scrub: true,
              onRefresh: setHeight,
            },
          },
        );
      }

      return () => {
        document.documentElement.classList.remove('footer-reveal');
        document.querySelector('.security-shield')?.classList.remove('is-approved');
      };
    });

    // Phones: no pinning, just the shield approving once it's in view.
    media.add('(max-width: 1080px)', () => {
      ScrollTrigger.create({
        trigger: '.security-shield',
        start: 'top 70%',
        onEnter: () => document.querySelector('.security-shield')?.classList.add('is-approved'),
      });
    });

    // Fonts and images can change heights after load.
    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener('load', refresh);

    return () => {
      window.removeEventListener('load', refresh);
      document.removeEventListener('click', onClick);
      media.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, []);

  return null;
}
