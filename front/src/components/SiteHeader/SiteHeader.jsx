import { useCallback, useEffect, useRef, useState } from 'react';
import Search from '@mui/icons-material/esm/Search';
import Link from '../../routing/Link';
import { getPlayersPath, getTeamsPath } from '../../routing/routes';
import DarkModeToggle from '../DarkModeToggle/DarkModeToggle';
import SiteSearch from './SiteSearch';
import './SiteHeader.scss';

const SECTIONS = [
  { label: 'Games', href: '/', routes: ['game'] },
  { label: 'Teams', href: getTeamsPath(), routes: ['teams', 'team'] },
  { label: 'Players', href: getPlayersPath(), routes: ['players', 'player'] },
];

export default function SiteHeader({ routeName }) {
  const isGamePage = routeName === 'game';
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchToggleRef = useRef(null);
  const returnsFocusRef = useRef(false);
  const closeSearch = useCallback(({ restoreFocus = false } = {}) => {
    returnsFocusRef.current = restoreFocus;
    setIsSearchOpen(false);
  }, []);
  // Once the header is back: its button can't take focus while the search covers it.
  useEffect(() => {
    if (isSearchOpen || !returnsFocusRef.current) return;
    returnsFocusRef.current = false;
    searchToggleRef.current?.focus();
  }, [isSearchOpen]);
  // The game page starts over at today's games, so its own links home are full loads.
  const HomeLink = isGamePage ? 'a' : Link;
  // The page's heading is the site's name on the game page; other pages have their own.
  const Name = isGamePage ? 'h1' : 'span';

  return (
    <header className={`appHeader${isSearchOpen ? ' isSearchOpen' : ''}`}>
      <HomeLink className="appBranding" href="/" aria-label="MinutesMap home">
        <picture>
          <source type="image/avif" srcSet="/logo-70.avif 1x, /logo-140.avif 2x" />
          <source type="image/webp" srcSet="/logo-70.webp 1x, /logo-140.webp 2x" />
          <img
            src="/logo-70.png"
            srcSet="/logo-70.png 1x, /logo-140.png 2x"
            width="70"
            height="70"
            alt="MinutesMap logo"
            className="appLogo"
          />
        </picture>
        <Name className="appName">MinutesMap</Name>
      </HomeLink>
      <nav className="siteNav" aria-label="Site">
        {SECTIONS.map(({ label, href, routes }) => {
          const isActive = routes.includes(routeName);
          const SectionLink = href === '/' ? HomeLink : Link;
          return (
            <SectionLink
              key={label}
              href={href}
              className={`siteNavLink${isActive ? ' isActive' : ''}`}
              aria-current={isActive ? 'true' : undefined}
            >
              {label}
            </SectionLink>
          );
        })}
      </nav>
      <div className="appHeaderActions">
        <SiteSearch isOpen={isSearchOpen} onClose={closeSearch} />
        <button
          ref={searchToggleRef}
          type="button"
          className="siteSearchToggle"
          aria-label="Search teams and players"
          aria-expanded={isSearchOpen}
          onClick={() => setIsSearchOpen(true)}
        >
          <Search fontSize="small" />
        </button>
        <DarkModeToggle />
      </div>
    </header>
  );
}
