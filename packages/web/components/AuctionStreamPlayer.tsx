'use client';

import { useState, useEffect } from 'react';
import {
  buildYouTubeLiveEmbedUrl,
  getYouTubeThumbUrl,
  getYouTubeWatchUrl,
} from '@/lib/auction';

interface AuctionStreamPlayerProps {
  videoId: string;
  title: string;
  /** When true, shows lightweight thumbnail poster until tapped (ideal for replays / lists). */
  posterFirst?: boolean;
  /** Auto-starts playback when iframe mounts (used after user tap or on live watch stage). */
  autoplay?: boolean;
  /** Show subtle loading skeleton behind iframe while YouTube initializes. */
  priority?: boolean;
  className?: string;
}

export default function AuctionStreamPlayer({
  videoId,
  title,
  posterFirst = false,
  autoplay = false,
  priority = false,
  className = '',
}: AuctionStreamPlayerProps) {
  const [activated, setActivated] = useState(!posterFirst);
  const [loaded, setLoaded] = useState(false);
  const [thumbFallback, setThumbFallback] = useState(false);

  useEffect(() => {
    setActivated(!posterFirst);
    setLoaded(false);
    setThumbFallback(false);
  }, [videoId, posterFirst]);

  if (!videoId) {
    return (
      <div
        className={`relative aspect-video w-full overflow-hidden rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] flex flex-col items-center justify-center p-6 text-center ${className}`}
      >
        <p className="text-sm font-medium text-[var(--gc-text-2)]">Stream link unavailable</p>
        <p className="mt-1 text-xs text-[var(--gc-text-3)]">Check back shortly once the broadcast starts.</p>
      </div>
    );
  }

  const thumbUrl = getYouTubeThumbUrl(videoId, thumbFallback ? 'hqdefault' : 'maxresdefault');
  const embedUrl = buildYouTubeLiveEmbedUrl(videoId, { autoplay: autoplay || (posterFirst && activated) });
  const watchUrl = getYouTubeWatchUrl(videoId);

  const frameStyle = className || 'rounded-2xl border border-[var(--gc-border)]';

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden bg-black ${frameStyle}`}
    >
      {!activated ? (
        <button
          type="button"
          onClick={() => setActivated(true)}
          aria-label={`Play ${title}`}
          className="group relative h-full w-full cursor-pointer overflow-hidden bg-black focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-brand)]"
        >
          <img
            src={thumbUrl}
            alt={title}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={priority ? 'high' : 'auto'}
            onError={() => {
              if (!thumbFallback) setThumbFallback(true);
            }}
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02] motion-reduce:transition-none"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--gc-brand)] text-[var(--gc-brand-on)] shadow-lg transition-transform duration-200 ease-out group-hover:scale-105 group-active:scale-95 motion-reduce:transition-none">
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="ml-0.5"
              >
                <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />
              </svg>
            </span>
          </span>
        </button>
      ) : (
        <>
          {!loaded && (
            <div
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center bg-[var(--gc-sunken)]"
            >
              <img
                src={thumbUrl}
                alt=""
                loading="eager"
                decoding="async"
                onError={() => {
                  if (!thumbFallback) setThumbFallback(true);
                }}
                className="h-full w-full object-cover opacity-35"
              />
              <span className="absolute h-10 w-10 animate-spin rounded-full border-2 border-[var(--gc-border-strong)] border-t-[var(--gc-brand)] motion-reduce:animate-none" />
            </div>
          )}
          <iframe
            key={embedUrl}
            src={embedUrl}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            loading={priority ? 'eager' : 'lazy'}
            onLoad={() => setLoaded(true)}
            className={`relative z-10 h-full w-full border-0 transition-opacity duration-300 motion-reduce:transition-none ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
          <noscript>
            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 text-sm font-semibold text-white underline"
            >
              Watch on YouTube
            </a>
          </noscript>
        </>
      )}
    </div>
  );
}
