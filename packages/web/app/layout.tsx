import type { Metadata } from "next";
const SpeedInsights = () => null;
const Analytics = () => null;
import NotificationToast from '../components/NotificationToast';
import Feedback from '../components/Feedback';
import PageLoader from '../components/PageLoader';
import MobilePwaSplash from '../components/MobilePwaSplash';
import PinchGuard from '../components/PinchGuard';
import OfflineIndicator from '../components/OfflineIndicator';
import SentryBootstrap from '../components/SentryBootstrap';
import AutoPushPrompt from '../components/AutoPushPrompt';
import TelemetryTracker from '../components/TelemetryTracker';
import type { Viewport } from "next";
import { gcDisplay, gcBody, geistMono, gcAnton, gclDisplay, gclBody, landingSans, gcSerif, gcPlayfair, gcScript } from "./fonts/fonts";
import Script from "next/script";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  SITE_NAME,
  buildRootJsonLd,
  getSiteUrl,
} from "@/lib/seo";
import "./globals.css";

const BASE_URL = getSiteUrl();
const GA_ID = process.env.NEXT_PUBLIC_GA_ID || '';
const ADSENSE_ID = process.env.NEXT_PUBLIC_ADSENSE_ID || '';

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: { default: DEFAULT_TITLE, template: `%s | ${SITE_NAME}` },
  description: DEFAULT_DESCRIPTION,
  keywords: [
    'gullycast',
    'gully cricket live',
    'live local cricket streaming',
    'box cricket live score',
    'local cricket tournament streaming',
    'ball by ball live score',
    'cricket turf booking near me',
    'live cricket chat',
  ],
  applicationName: SITE_NAME,
  creator: SITE_NAME,
  alternates: { canonical: BASE_URL },
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: SITE_NAME,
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
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: '16x16 32x32 48x48', type: 'image/x-icon' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    type: 'website',
    url: BASE_URL,
    siteName: SITE_NAME,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    locale: 'en_IN',
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
    : {}),
};

const jsonLd = buildRootJsonLd();

export const viewport: Viewport = {
  themeColor: '#000000',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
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
      className={`${gcDisplay.variable} ${gcBody.variable} ${geistMono.variable} ${gcAnton.variable} ${gclDisplay.variable} ${gclBody.variable} ${landingSans.variable} ${gcSerif.variable} ${gcPlayfair.variable} ${gcScript.variable} h-full antialiased`}
    >
      <head>
        {/* apply the saved theme, frost, and hardware perf tier before first paint — every page, no flash */}
        <script
          dangerouslySetInnerHTML={{
            __html: "try{var t=localStorage.getItem('gc-theme');if(t==='daylight'||t==='dark'){document.documentElement.dataset.theme=t}var f=localStorage.getItem('gc-frost');var rm=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;var dm=navigator.deviceMemory;var hc=navigator.hardwareConcurrency;var lowEnd=(dm&&dm<=2)||(hc&&hc<=2)||rm;document.documentElement.dataset.frost=(f==='off'||(!f&&lowEnd))?'off':'on';var c=navigator.connection;var et=c&&c.effectiveType?String(c.effectiveType).toLowerCase():'';var isAnd=/Android/i.test(navigator.userAgent||'');var lowPerf=Boolean((dm&&dm<=4)||(hc&&hc<=2)||(hc&&hc<=4&&isAnd)||(c&&c.saveData)||(et==='slow-2g'||et==='2g'||et==='3g')||rm);document.documentElement.dataset.perf=lowPerf?'low':'high';var sp=localStorage.getItem('gc-splash-theme')==='daylight'?'daylight':'dusk';var p=location.pathname||'/';var skip=p.indexOf('/auth/')===0||p.indexOf('/admin')===0||p.indexOf('/dev')===0||/\\/score\\/?$/.test(p);var force=/(?:[?&])splash=1(?:&|$)/.test(location.search||'');var mob=window.matchMedia&&(window.matchMedia('(max-width: 1024px)').matches||window.matchMedia('(display-mode: standalone)').matches);if(force||(!skip&&mob&&!lowPerf)){document.documentElement.dataset.gcSplashBoot=sp;setTimeout(function(){delete document.documentElement.dataset.gcSplashBoot},4000)}}catch(e){}",
          }}
        />
        {/* Pure solid launch canvas on iOS PWAs so no static icon flashes before the animated WebGL splash */}
        <link rel="apple-touch-startup-image" href="/splash-black.png" media="(prefers-color-scheme: dark)" />
        <link rel="apple-touch-startup-image" href="/splash-white.png" media="(prefers-color-scheme: light)" />
        <link rel="apple-touch-startup-image" href="/splash-black.png" />
        {/* <head>'s viewport and manifest links come from Next.js typed exports */}
        {/* warm the TLS handshake for the map tiles and live video embeds while other assets load */}
        <link rel="preconnect" href="https://tiles.openfreemap.org" crossOrigin="" />
        <link rel="dns-prefetch" href="https://tiles.openfreemap.org" />
        <link rel="preconnect" href="https://www.youtube-nocookie.com" crossOrigin="" />
        <link rel="dns-prefetch" href="https://www.youtube-nocookie.com" />
        <link rel="preconnect" href="https://www.youtube.com" crossOrigin="" />
        <link rel="dns-prefetch" href="https://www.youtube.com" />
        <link rel="preconnect" href="https://i.ytimg.com" crossOrigin="" />
        <link rel="dns-prefetch" href="https://i.ytimg.com" />
        <link rel="preconnect" href="https://res.cloudinary.com" crossOrigin="" />
        <link rel="dns-prefetch" href="https://res.cloudinary.com" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <MobilePwaSplash />
        <PageLoader />
        <PinchGuard />
        {children}
        <NotificationToast />
        <AutoPushPrompt />
        <SentryBootstrap />
        <TelemetryTracker />
        <OfflineIndicator />
        <Feedback />
        <SpeedInsights />
        <Analytics />
        <Script id="sw-register" strategy="afterInteractive">
          {`if('serviceWorker' in navigator && window.self === window.top) { navigator.serviceWorker.register('/sw.js').catch(function(){}); }`}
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
