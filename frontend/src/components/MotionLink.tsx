import type { ComponentPropsWithRef } from 'react';
import { flushSync } from 'react-dom';
import { Link, useLinkClickHandler } from 'react-router-dom';
import { revealPage } from '../lib/pageWave';

/** Let React Router handle the link and history, including keyboard navigation. */
export function MotionLink({ onClick, ...props }: ComponentPropsWithRef<typeof Link>) {
  const follow = useLinkClickHandler(props.to, props);
  return (
    <Link {...props} onClick={(event) => {
      onClick?.(event);
      const link = event.currentTarget;
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
          event.altKey || event.shiftKey || link.target || link.hasAttribute('download') ||
          link.origin !== location.origin || link.pathname === location.pathname || link.hash ||
          props.reloadDocument || !/^\/(?:blog|portfolio|friends|resume|$)(?:\/|$)/.test(link.pathname) ||
          !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      event.preventDefault();
      const rect = link.getBoundingClientRect();
      const x = event.detail ? event.clientX : rect.left + rect.width / 2;
      const y = event.detail ? event.clientY : rect.top + rect.height / 2;
      revealPage(x, y, () => flushSync(() => follow(event)));
    }} />
  );
}
