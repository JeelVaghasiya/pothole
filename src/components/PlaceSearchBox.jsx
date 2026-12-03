import React, { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Navigation, Search, X } from 'lucide-react';
import { formatDistance } from '../lib/geo';
import { searchPlaces } from '../lib/routing';

export default function PlaceSearchBox({
  userCoords = null,
  potholes = [],
  onSelectPlace,
  onClear,
  selectedLabel = '',
  placeholder = 'Search places, roads, or landmarks...',
  compact = false,
}) {
  const [query, setQuery] = useState(selectedLabel || '');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const debounceRef = useRef(null);

  useEffect(() => {
    setQuery(selectedLabel || '');
  }, [selectedLabel]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const runSearch = async (text) => {
    const trimmed = text.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }
    setLoading(true);
    try {
      const hits = await searchPlaces(trimmed, userCoords, potholes);
      setResults(hits);
      setOpen(true);
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (val) => {
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (val.trim().length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }
    debounceRef.current = setTimeout(() => runSearch(val), 360);
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (debounceRef.current) clearTimeout(debounceRef.current);
    runSearch(query);
  };

  const handleChoose = (place) => {
    setQuery(place.name);
    setOpen(false);
    onSelectPlace?.(place);
  };

  return (
    <div ref={rootRef} className="relative w-full">
      <form onSubmit={handleFormSubmit} className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3.5 h-4 w-4 text-accent-text"
          aria-hidden="true"
        />
        <input
          type="search"
          aria-label="Search destination or place"
          value={query}
          onChange={(e) => handleInputChange(e.target.value)}
          onFocus={() => {
            if (results.length > 0) setOpen(true);
          }}
          placeholder={placeholder}
          className={`w-full rounded-full border border-border-default bg-bg-surface/96 pr-20 pl-10 text-text-primary shadow-lg backdrop-blur-md focus:border-accent-solid focus:outline-none ${
            compact ? 'h-11 text-sm sm:text-xs' : 'h-12 text-sm'
          }`}
        />
        <div className="absolute right-1.5 flex items-center gap-1">
          {loading && <Loader2 className="h-4 w-4 animate-spin text-accent-text" aria-hidden="true" />}
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setResults([]);
                setOpen(false);
                onClear?.();
              }}
              aria-label="Clear search"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-text-muted hover:bg-bg-sunken hover:text-text-primary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="submit"
            aria-label="Go to place"
            className="flex h-8 cursor-pointer items-center rounded-full bg-accent-solid px-3 text-xs font-bold text-text-on-accent shadow-sm hover:bg-accent-solid-hover"
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </form>

      {open && (
        <ul
          role="listbox"
          aria-label="Place search suggestions"
          className="absolute right-0 left-0 z-50 mt-1.5 max-h-60 overflow-y-auto rounded-2xl border border-border-default bg-bg-surface p-1.5 shadow-xl"
        >
          {results.length === 0 ? (
            <li className="px-3 py-2.5 text-xs text-text-muted">
              No places found for &quot;{query}&quot;. Try another road or landmark.
            </li>
          ) : (
            results.map((place) => (
              <li key={place.id}>
                <button
                  type="button"
                  onClick={() => handleChoose(place)}
                  className="flex w-full cursor-pointer items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-bg-sunken"
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-text-primary">
                        {place.name}
                      </span>
                      {place.distanceM != null && (
                        <span className="font-mono shrink-0 text-[10px] font-semibold text-accent-text">
                          {formatDistance(place.distanceM)}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-text-secondary">{place.displayName}</p>
                  </div>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
