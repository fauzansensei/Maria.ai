import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  X,
  Search,
  MapPin,
  Crosshair,
  ExternalLink,
  MessageSquare,
  Loader2,
  AlertCircle,
  Star,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.tsx';

export interface SelectedMapPlace {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  userRatingCount?: number;
  googleMapsURI?: string;
}

export interface MariaMapsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAskMariaWithPlace: (prompt: string, location?: { latitude: number; longitude: number }) => void;
}

const DEFAULT_CENTER = { lat: -6.2088, lng: 106.8456 };
const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

function dispatchQuotaErrorIfMatched(err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err || '');
  if (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceededError')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

interface InnerMapsProps {
  isEn: boolean;
  onClose: () => void;
  onAskMariaWithPlace: (prompt: string, location?: { latitude: number; longitude: number }) => void;
}

const InnerGoogleMapsView: React.FC<InnerMapsProps> = ({
  isEn,
  onClose,
  onAskMariaWithPlace,
}) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const [selectedPlace, setSelectedPlace] = useState<SelectedMapPlace | null>(null);
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (!placesLib) return;
    if (!trimmedQuery) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setSearchError(null);
      setIsSearching(false);
      return;
    }

    const requestKey = `${trimmedQuery}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsSearching(true);
      setSearchError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmedQuery,
        sessionToken: sessionTokenRef.current,
        language: isEn ? 'en' : 'id',
        region: isEn ? 'US' : 'ID',
      })
        .then((res) => {
          if (cancelled) return;
          setSuggestions(res.suggestions || []);
          setIsSearching(false);
          setShowSuggestions(true);
        })
        .catch((err) => {
          if (cancelled) return;
          dispatchQuotaErrorIfMatched(err);
          setSuggestions([]);
          setIsSearching(false);
          setSearchError(
            isEn
              ? 'Unable to load place suggestions right now.'
              : 'Tidak dapat memuat saran tempat saat ini.'
          );
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, trimmedQuery, retryCount, isEn]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      const prediction = suggestion.placePrediction;
      if (!prediction) return;
      setShowSuggestions(false);
      setSearchError(null);
      setIsSearching(true);
      try {
        const place = prediction.toPlace();
        await place.fetchFields({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'rating',
            'userRatingCount',
            'googleMapsURI',
          ],
        });
        sessionTokenRef.current = null;
        if (!place.location) {
          setSearchError(
            isEn ? 'Coordinates are not available for this place.' : 'Koordinat tidak tersedia untuk lokasi ini.'
          );
          setIsSearching(false);
          return;
        }
        const lat = place.location.lat();
        const lng = place.location.lng();
        const nextPlace: SelectedMapPlace = {
          id: place.id || `${lat},${lng}`,
          name: place.displayName || prediction.text?.text || '',
          address: place.formattedAddress || '',
          lat,
          lng,
          rating: typeof place.rating === 'number' ? place.rating : undefined,
          userRatingCount:
            typeof place.userRatingCount === 'number' ? place.userRatingCount : undefined,
          googleMapsURI: place.googleMapsURI || undefined,
        };
        setSelectedPlace(nextPlace);
        setQuery(nextPlace.name);
        setInfoOpen(true);
        map?.panTo({ lat, lng });
        map?.setZoom(15);
      } catch (err) {
        dispatchQuotaErrorIfMatched(err);
        setSearchError(
          isEn ? 'Failed to fetch place details.' : 'Gagal memuat detail lokasi.'
        );
      } finally {
        setIsSearching(false);
      }
    },
    [isEn, map]
  );

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setSearchError(
        isEn ? 'Geolocation is not supported on this device.' : 'Fitur lokasi tidak didukung di perangkat ini.'
      );
      return;
    }
    setIsLocating(true);
    setSearchError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserPos(coords);
        map?.panTo(coords);
        map?.setZoom(14);
        setIsLocating(false);
      },
      () => {
        setIsLocating(false);
        setSearchError(
          isEn
            ? 'Location permission denied. You can still search any place above.'
            : 'Izin lokasi belum diaktifkan. Kamu tetap bisa mencari lokasi langsung di kotak atas.'
        );
      },
      { timeout: 8000, maximumAge: 60_000 }
    );
  };

  const handleAskMaria = () => {
    if (selectedPlace) {
      const details = [
        isEn
          ? `Give me useful info, tips, and nearby recommendations around this location from Google Maps:`
          : `Berikan informasi lengkap, tips, dan rekomendasi menarik di sekitar lokasi dari Google Maps ini:`,
        `${selectedPlace.name}`,
        selectedPlace.address ? `${isEn ? 'Address' : 'Alamat'}: ${selectedPlace.address}` : '',
        typeof selectedPlace.rating === 'number'
          ? `Rating: ${selectedPlace.rating}${selectedPlace.userRatingCount ? ` (${selectedPlace.userRatingCount})` : ''}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');
      onAskMariaWithPlace(details, { latitude: selectedPlace.lat, longitude: selectedPlace.lng });
      onClose();
      return;
    }
    if (userPos) {
      onAskMariaWithPlace(
        isEn
          ? 'Find interesting places and top-rated spots near my current location.'
          : 'Carikan tempat menarik dan rekomendasi populer di sekitar lokasi saya sekarang.',
        { latitude: userPos.lat, longitude: userPos.lng }
      );
      onClose();
    }
  };

  return (
    <div className="flex flex-col h-full w-full">
      {/* Top Bar */}
      <div
        className="shrink-0 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/95 dark:bg-[#14161c] px-3 py-2.5 flex flex-col gap-2 z-20"
        style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="w-4 h-4 text-[var(--maria-accent,#2563eb)] shrink-0" />
            <span className="text-sm font-semibold truncate text-slate-900 dark:text-white">
              {isEn ? 'Google Maps' : 'Peta Google'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={isLocating}
              title={isEn ? 'My location' : 'Lokasi saya'}
              aria-label={isEn ? 'My location' : 'Lokasi saya'}
              className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] cursor-pointer disabled:opacity-50"
            >
              {isLocating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Crosshair className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              title={isEn ? 'Close Map' : 'Tutup Peta'}
              aria-label={isEn ? 'Close Map' : 'Tutup Peta'}
              className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] cursor-pointer"
            >
              <X className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>

        {/* Places (New) Autocomplete Search Input */}
        <div className="relative">
          <div className="flex items-center gap-2 px-3 min-h-[44px] sm:min-h-[40px] rounded-xl bg-white dark:bg-[#0e0f12] border border-slate-200 dark:border-white/[0.1] focus-within:border-[var(--maria-accent,#2563eb)]">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              placeholder={
                isEn ? 'Search places, restaurants, addresses...' : 'Cari tempat, restoran, atau alamat...'
              }
              aria-label={isEn ? 'Search Google Maps' : 'Cari lokasi di Google Maps'}
              className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
            />
            {isSearching && <Loader2 className="w-4 h-4 animate-spin text-slate-400 shrink-0" />}
            {query && !isSearching && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSuggestions([]);
                  setShowSuggestions(false);
                }}
                aria-label={isEn ? 'Clear search' : 'Hapus pencarian'}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 mt-1.5 rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#181a22] shadow-xl overflow-hidden max-h-64 overflow-y-auto z-30 divide-y divide-slate-100 dark:divide-white/[0.06]">
              {suggestions.map((s, idx) => {
                const pred = s.placePrediction;
                const mainText = pred?.mainText?.text || pred?.text?.text || '';
                const secondary = pred?.secondaryText?.text || '';
                if (!mainText) return null;
                return (
                  <button
                    key={pred?.placeId || idx}
                    type="button"
                    onClick={() => void handleSelectSuggestion(s)}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/[0.05] flex items-start gap-2.5 cursor-pointer"
                  >
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {mainText}
                      </div>
                      {secondary && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {secondary}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {searchError && (
          <div className="flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl px-3 py-2">
            <span className="flex items-center gap-1.5 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{searchError}</span>
            </span>
            {trimmedQuery && (
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                className="font-semibold underline shrink-0 cursor-pointer"
              >
                {isEn ? 'Retry' : 'Ulang'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Explicit-height Map Container (prevents 0x0 collapse) */}
      <div className="flex-1 min-h-[300px] w-full relative">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={DEFAULT_CENTER}
          defaultZoom={12}
          gestureHandling="greedy"
          disableDefaultUI={false}
          className="w-full h-full"
          style={{ width: '100%', height: '100%' }}
        >
          {userPos && (
            <AdvancedMarker position={userPos} title={isEn ? 'Your location' : 'Lokasi Anda'}>
              <Pin background="#2563eb" borderColor="#1d4ed8" glyphColor="#ffffff" />
            </AdvancedMarker>
          )}

          {selectedPlace && (
            <AdvancedMarker
              position={{ lat: selectedPlace.lat, lng: selectedPlace.lng }}
              title={selectedPlace.name}
              onClick={() => setInfoOpen(true)}
            />
          )}

          {selectedPlace && infoOpen && (
            <InfoWindow
              position={{ lat: selectedPlace.lat, lng: selectedPlace.lng }}
              onCloseClick={() => setInfoOpen(false)}
            >
              <div className="max-w-[220px] text-slate-900 space-y-1 p-0.5">
                <div className="text-xs font-semibold leading-snug">{selectedPlace.name}</div>
                {selectedPlace.address && (
                  <div className="text-[11px] text-slate-600 leading-snug">
                    {selectedPlace.address}
                  </div>
                )}
                {typeof selectedPlace.rating === 'number' && (
                  <div className="flex items-center gap-1 text-[11px] font-medium text-amber-700">
                    <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                    <span>{selectedPlace.rating}</span>
                    {selectedPlace.userRatingCount ? (
                      <span className="text-slate-500 font-normal">
                        ({selectedPlace.userRatingCount})
                      </span>
                    ) : null}
                  </div>
                )}
                {selectedPlace.googleMapsURI && (
                  <a
                    href={selectedPlace.googleMapsURI}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline pt-0.5"
                  >
                    <span>{isEn ? 'Open in Google Maps' : 'Buka di Google Maps'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>

      {/* Bottom Action Bar */}
      {(selectedPlace || userPos) && (
        <div
          className="shrink-0 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/95 dark:bg-[#14161c] px-4 py-3 flex items-center justify-between gap-3"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {selectedPlace ? selectedPlace.name : isEn ? 'Current location' : 'Lokasi saat ini'}
            </div>
            {selectedPlace?.address && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {selectedPlace.address}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleAskMaria}
            className="inline-flex items-center gap-2 px-4 min-h-[42px] rounded-xl bg-[var(--maria-accent,#2563eb)] text-white text-xs sm:text-sm font-medium shrink-0 cursor-pointer active:scale-[0.98]"
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span>{isEn ? 'Ask Maria' : 'Tanya Maria'}</span>
          </button>
        </div>
      )}
    </div>
  );
};

export const MariaMapsModal: React.FC<MariaMapsModalProps> = ({
  isOpen,
  onClose,
  onAskMariaWithPlace,
}) => {
  const { isEn } = useLanguage();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Google Maps View' : 'Peta Google'}
      className="fixed inset-0 z-[70] bg-black/55 dark:bg-black/75 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full h-full sm:h-[86vh] sm:max-w-4xl bg-white dark:bg-[#0e0f12] text-slate-900 dark:text-slate-100 sm:border sm:border-slate-200 dark:sm:border-white/[0.08] rounded-none sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        {!MAPS_API_KEY ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <MapPin className="w-8 h-8 text-slate-400" />
            <h2 className="text-base font-semibold">
              {isEn ? 'Google Maps key not configured' : 'Kunci Google Maps belum tersedia'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
              {isEn
                ? 'Enable Google Maps Platform to display the interactive map and place search.'
                : 'Aktifkan Google Maps Platform terlebih dahulu untuk menampilkan peta interaktif dan pencarian lokasi.'}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-white cursor-pointer"
            >
              {isEn ? 'Close' : 'Tutup'}
            </button>
          </div>
        ) : (
          <APIProvider
            apiKey={MAPS_API_KEY}
            libraries={['places', 'marker']}
            language={isEn ? 'en' : 'id'}
            region={isEn ? 'US' : 'ID'}
          >
            <InnerGoogleMapsView
              isEn={isEn}
              onClose={onClose}
              onAskMariaWithPlace={onAskMariaWithPlace}
            />
          </APIProvider>
        )}
      </div>
    </div>,
    document.body
  );
};
