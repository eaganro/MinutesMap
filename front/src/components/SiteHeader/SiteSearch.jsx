import { useEffect, useId, useRef, useState } from 'react';
import Close from '@mui/icons-material/esm/Close';
import { loadLeague } from '../../data/seasonData';
import {
  addEarlierPlayers,
  needsEarlierPlayers,
  searchSite,
  toPlayerEntries,
} from '../../domain/season/search';
import { getCurrentSeason, getKnownSeasons } from '../../domain/season/seasons';
import { navigate } from '../../routing/router';
import Link from '../../routing/Link';
import { trackFeatureUse } from '../../helpers/analytics';
import TeamLogo from '../Schedule/TeamLogo';

const isTypingTarget = (target) =>
  target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName || '');

/**
 * Jumps to any team or player. This season's players load once someone reaches for the box;
 * last season's only when a search finds none of them, for anyone who hasn't played since.
 */
export default function SiteSearch({ isOpen, onClose }) {
  const listId = useId();
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [players, setPlayers] = useState({ status: 'idle', entries: [] });
  const [earlierStatus, setEarlierStatus] = useState('idle');
  const [isListOpen, setIsListOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const results = searchSite(query, players.entries);
  const isShowingList = isListOpen && query.trim() !== '';

  const loadPlayers = () => {
    if (players.status !== 'idle') return;
    setPlayers({ status: 'loading', entries: [] });
    loadLeague(getCurrentSeason()).then(
      (league) => {
        setPlayers({ status: 'ready', entries: toPlayerEntries(league) });
      },
      () => setPlayers({ status: 'idle', entries: [] }),
    );
  };

  const isMissingPlayer = players.status === 'ready' && needsEarlierPlayers(query, players.entries);
  useEffect(() => {
    if (!isMissingPlayer || earlierStatus !== 'idle') return;
    const season = getKnownSeasons()[1];
    if (!season) return;
    setEarlierStatus('loading');
    loadLeague(season).then(
      (league) => {
        const earlier = toPlayerEntries(league, season);
        setPlayers(({ status, entries }) => ({
          status,
          entries: addEarlierPlayers(entries, earlier),
        }));
        setEarlierStatus('ready');
      },
      // Tried again the next time someone opens the search.
      () => setEarlierStatus('failed'),
    );
  }, [isMissingPlayer, earlierStatus]);

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || isTypingTarget(event.target)) {
        return;
      }
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    const handlePointerDown = (event) => {
      if (rootRef.current?.contains(event.target)) return;
      setIsListOpen(false);
      onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [onClose]);

  const finish = () => {
    trackFeatureUse('site-search');
    setIsListOpen(false);
    setQuery('');
    inputRef.current?.blur();
    onClose();
  };

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((index) => Math.max(0, Math.min(index + step, results.length - 1)));
    } else if (event.key === 'Enter' && results[activeIndex]) {
      event.preventDefault();
      navigate(results[activeIndex].href);
      finish();
    } else if (event.key === 'Escape') {
      setIsListOpen(false);
      inputRef.current?.blur();
      onClose();
    }
  };

  return (
    <div ref={rootRef} className={`siteSearch${isOpen ? ' isOpen' : ''}`} role="search">
      <input
        ref={inputRef}
        type="search"
        className="siteSearchInput"
        role="combobox"
        aria-label="Search teams and players"
        aria-expanded={isShowingList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          isShowingList && results[activeIndex] ? `${listId}-${activeIndex}` : undefined
        }
        placeholder="Search teams and players"
        autoComplete="off"
        spellCheck={false}
        value={query}
        onPointerEnter={loadPlayers}
        onFocus={() => {
          loadPlayers();
          if (earlierStatus === 'failed') setEarlierStatus('idle');
          setIsListOpen(true);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(0);
          setIsListOpen(true);
        }}
        onKeyDown={handleKeyDown}
      />
      <kbd className="siteSearchKey" aria-hidden="true">
        /
      </kbd>
      {/* Phones, where the search covers the rest of the header. */}
      <button
        type="button"
        className="siteSearchClose"
        aria-label="Close search"
        onClick={() => {
          setQuery('');
          setIsListOpen(false);
          onClose({ restoreFocus: true });
        }}
      >
        <Close fontSize="small" />
      </button>
      {isShowingList && (
        <div className="siteSearchPanel">
          <div id={listId} role="listbox" aria-label="Teams and players">
            {results.map((result, index) => (
              <Link
                key={result.key}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                tabIndex={-1}
                href={result.href}
                className={`siteSearchResult${index === activeIndex ? ' isActive' : ''}`}
                onPointerEnter={() => setActiveIndex(index)}
                onClick={finish}
              >
                <TeamLogo team={result.team} size={20} />
                <span className="siteSearchName">{result.label}</span>
                <span className="siteSearchHint">{result.hint}</span>
              </Link>
            ))}
          </div>
          {!results.length && (
            <p className="siteSearchNote" role="status">
              {players.status === 'loading' || earlierStatus === 'loading'
                ? 'Loading players…'
                : `No team or player matches “${query.trim()}”.`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
