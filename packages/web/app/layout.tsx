import type { Metadata } from "next";
const SpeedInsights = () => null;
const Analytics = () => null;
import NotificationToast from '../components/NotificationToast';
import Feedback from '../components/Feedback';
import PageLoader from '../components/PageLoader';
import PinchGuard from '../components/PinchGuard';
import type { Viewport } from "next";
import { gcDisplay, gcBody, geistMono, gcAnton, gclDisplay, gclBody, landingSans } from "./fonts/fonts";
import Script from "next/script";
import "./globals.css";

import {
  SITE_NAME,
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  getSiteUrl,
  buildRootJsonLd,
} from "../lib/seo";
import { getCdnPreconnectOrigin } from "../lib/cdn";

const BASE_URL = getSiteUrl();
const CDN_ORIGIN = getCdnPreconnectOrigin();
const rawGa = (process.env.NEXT_PUBLIC_GA_ID || '').trim();
const rawAdsense = (process.env.NEXT_PUBLIC_ADSENSE_ID || '').trim();
const GA_ID = /^G-X+$/i.test(rawGa) ? '' : rawGa;
const ADSENSE_ID = /^ca-pub-x+$/i.test(rawAdsense) ? '' : rawAdsense;

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  applicationName: SITE_NAME,
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  keywords: [
    'gullycast',
    'live cricket streaming',
    'local cricket live',
    'gully cricket broadcast',
    'box cricket live score',
    'ball by ball cricket scoring app',
    'local cricket tournament streaming',
    'cricket turf booking near me',
    'free live cricket matches',
    'cricket highlights reel',
    'AI cricket commentary',
  ],
  authors: [{ name: SITE_NAME, url: BASE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  category: 'sports',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '32x32', type: 'image/x-icon' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: BASE_URL,
    siteName: SITE_NAME,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  alternates: {
    canonical: BASE_URL,
  },
};

const jsonLd = buildRootJsonLd();

export const viewport: Viewport = {
  themeColor: '#04060b',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      /* the before-paint script sets data-theme on this element; without
         suppression React hydration wipes the attribute back to default */
      suppressHydrationWarning
      className={`${gcDisplay.variable} ${gcBody.variable} ${geistMono.variable} ${gcAnton.variable} ${gclDisplay.variable} ${gclBody.variable} ${landingSans.variable} h-full antialiased`}
    >
      <head>
        {/* apply the saved theme before first paint — every page, no flash */}
        <script
          dangerouslySetInnerHTML={{
            __html: "try{var t=localStorage.getItem('gc-theme');if(t==='daylight'||t==='dark'){document.documentElement.dataset.theme=t}}catch(e){}",
          }}
        />
        {/* <head>'s viewport meta comes from the typed `viewport` export below
            — a manual duplicate here breaks mobile zoom consistency */}
        <link rel="manifest" href="/manifest.json" />
        {/* warm the TLS handshake for the map tiles while other assets load */}
        <link rel="preconnect" href="https://tiles.openfreemap.org" crossOrigin="" />
        <link rel="dns-prefetch" href="https://tiles.openfreemap.org" />
        {CDN_ORIGIN && (
          <>
            <link rel="preconnect" href={CDN_ORIGIN} crossOrigin="" />
            <link rel="dns-prefetch" href={CDN_ORIGIN} />
          </>
        )}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <PageLoader />
        <PinchGuard />
        {children}
        <NotificationToast />
        <Feedback />
        <SpeedInsights />
        <Analytics />
        <Script id="sw-register" strategy="afterInteractive">
          {`if('serviceWorker' in navigator) { navigator.serviceWorker.register('/sw.js'); }`}
        </Script>
        {GA_ID && (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
            <Script id="ga-init" strategy="afterInteractive">
              {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');`}
            </Script>
          </>
        )}
        {ADSENSE_ID && (
          <Script
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_ID}`}
            strategy="afterInteractive"
            crossOrigin="anonymous"
          />
        )}
      </body>
    </html>
  );
}
