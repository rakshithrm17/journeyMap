import { useEffect, useMemo, useState } from 'react';
import { APP_CONFIG } from '../../config/appConfig';
import { GeoCoordinate, type GeocodingResult, type IGeocoder } from '../../core';
import { debounce } from '../../utils/debounce';

interface PlaceSearchInputProps {
  readonly geocoder: IGeocoder;
  readonly placeholder: string;
  readonly onSelect: (label: string, coordinate: GeoCoordinate) => void;
}

export function PlaceSearchInput({
  geocoder,
  placeholder,
  onSelect,
}: PlaceSearchInputProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [error, setError] = useState<string | null>(null);

  const runSearch = useMemo(
    () =>
      debounce(async (text: string) => {
        if (text.trim().length < 2) {
          setResults([]);
          setSearching(false);
          return;
        }
        setSearching(true);
        const matches = await geocoder.search(text, 5);
        setResults(matches);
        setSearching(false);
      }, APP_CONFIG.searchDebounceMs),
    [geocoder],
  );

  useEffect(() => () => runSearch.cancel(), [runSearch]);

  const handleQueryChange = (value: string) => {
    setQuery(value);
    setError(null);
    runSearch(value);
  };

  const handleChoose = (item: GeocodingResult) => {
    onSelect(item.label, item.coordinate);
    setQuery('');
    setResults([]);
    setError(null);
  };

  const handleManualAdd = () => {
    const lat = Number.parseFloat(manualLat);
    const lng = Number.parseFloat(manualLng);
    const label = query.trim();

    if (!label) {
      setError('Enter a place name first.');
      return;
    }
    if (!GeoCoordinate.isValidValues(lat, lng)) {
      setError('Valid coordinates required (lat -90..90, lng -180..180).');
      return;
    }
    onSelect(label, new GeoCoordinate(lat, lng));
    setQuery('');
    setManualLat('');
    setManualLng('');
    setShowManual(false);
    setError(null);
  };

  return (
    <div className="search-wrapper">
      <input
        type="text"
        className="input"
        placeholder={placeholder}
        value={query}
        onChange={(e) => handleQueryChange(e.target.value)}
      />

      {(searching || results.length > 0) && (
        <div className="search-dropdown">
          {searching && (
            <div className="search-option">
              <small>Searching places...</small>
            </div>
          )}
          {!searching &&
            results.map((item, idx) => (
              <button
                key={`${item.label}-${idx}`}
                type="button"
                className="search-option"
                onClick={() => handleChoose(item)}
              >
                <strong>{item.label}</strong>
                {item.subtitle && <small>{item.subtitle}</small>}
              </button>
            ))}
        </div>
      )}

      <div style={{ marginTop: 6, display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setShowManual((prev) => !prev)}
        >
          {showManual ? 'Hide coordinates' : 'Or enter lat/lng'}
        </button>
      </div>

      {showManual && (
        <div className="coord-grid">
          <input
            type="number"
            step="any"
            className="input"
            placeholder="Lat (e.g. 12.97)"
            value={manualLat}
            onChange={(e) => setManualLat(e.target.value)}
          />
          <input
            type="number"
            step="any"
            className="input"
            placeholder="Lng (e.g. 77.59)"
            value={manualLng}
            onChange={(e) => setManualLng(e.target.value)}
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={handleManualAdd}>
            Set
          </button>
        </div>
      )}

      {error && (
        <div className="alert alert-error" style={{ marginTop: 8 }}>
          {error}
        </div>
      )}
    </div>
  );
}
