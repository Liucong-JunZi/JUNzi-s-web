import { useLayoutEffect } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { Header } from './Header';
import { Footer } from './Footer';
import { PetersenBackground } from './PetersenBackground';

export function Layout() {
  const { pathname, hash } = useLocation();
  const action = useNavigationType();
  useLayoutEffect(() => {
    if (action === 'PUSH' && !hash) window.scrollTo(0, 0);
  }, [pathname, action, hash]);

  return (
    <div className="relative isolate flex min-h-screen flex-col">
      {pathname !== '/' && <PetersenBackground />}
      <Header />
      <main className="relative z-10 flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}