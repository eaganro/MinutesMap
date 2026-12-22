import { lazy, Suspense } from 'react';
import { useRoute } from '../../routing/router';
import App from './App';
import Footer from '../Footer/Footer';
import SiteHeader from '../SiteHeader/SiteHeader';
import ViewSwitch, { HoldView } from '../ViewSwitch/ViewSwitch';
import './App.scss';

// Most visits are to a game, so the season pages download only when one is opened.
const SeasonPages = lazy(() => import('../../pages/SeasonPages'));

function LoadingPage() {
  return (
    <main className="appMain loadingPage" aria-busy="true">
      <span className="appearsLate" role="status">
        Loading…
      </span>
    </main>
  );
}

/** The site's frame, around the game page or one of the season pages. */
export default function AppShell() {
  const route = useRoute();
  return (
    <div className="topLevel">
      <SiteHeader routeName={route.name} />
      <ViewSwitch
        isPage
        viewKey={route.path}
        loading={route.name === 'game' ? null : <LoadingPage />}
      >
        <Suspense fallback={<HoldView />}>
          {route.name === 'game' ? <App /> : <SeasonPages route={route} />}
        </Suspense>
      </ViewSwitch>
      <Footer />
    </div>
  );
}
