import { lazy, Suspense } from 'react';
import { useRoute } from '../../routing/router';
import App from './App';
import Footer from '../Footer/Footer';
import SiteHeader from '../SiteHeader/SiteHeader';
import './App.scss';

// Most visits are to a game, so the season pages download only when one is opened.
const SeasonPages = lazy(() => import('../../pages/SeasonPages'));

/** The site's frame, around the game page or one of the season pages. */
export default function AppShell() {
  const route = useRoute();
  return (
    <div className="topLevel">
      <SiteHeader routeName={route.name} />
      {route.name === 'game' ? (
        <App />
      ) : (
        <Suspense fallback={<main className="appMain seasonPage" aria-busy="true" />}>
          <SeasonPages route={route} />
        </Suspense>
      )}
      <Footer />
    </div>
  );
}
