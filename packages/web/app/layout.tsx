import type { Metadata } from "next";
const SpeedInsights = () => null;
const Analytics = () => null;
import NotificationToast from '../components/NotificationToast';
import Feedback from '../components/Feedback';
import PageLoader from '../components/PageLoader';
import MobilePwaSplash from '../components/MobilePwaSplash';
import PinchGuard from '../components/PinchGuard';
import OfflineIndicator from '../components/OfflineIndicator';
import type { Viewport } from "next";
import { gcDisplay, gcBody, geistMono, gcAnton, gclDisplay, gclBody, landingSans, gcSerif } from "./fonts/fonts";
import Script from "next/script";
import "./globals.css";

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://cricketlive.com';
const GA_ID = process.env.NEXT_PUBLIC_GA_ID || '';
const ADSENSE_ID = process.env.NEXT_PUBLIC_ADSENSE_ID || '';

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: { default: 'Gullycast', template: '%s | Gullycast' },
  description: 'Live cricket streaming with real-time ball-by-ball scores, multi-camera streams and live chat.',
  keywords: ['cricket', 'live cricket', 'cricket streaming', 'live scores', 'IPL', 'cricket match', 'gullycast'],
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Gullycast',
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
    siteName: 'Gullycast',
    title: 'Gullycast — Watch Cricket Live & Free',
    description: 'Live cricket streaming with real-time ball-by-ball scores, multi-camera streams and live chat.',
    images: [{ url: '/icon-512.png', width: 512, height: 512, alt: 'Gullycast' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Gullycast — Watch Cricket Live & Free',
    description: 'Live cricket streaming with real-time ball-by-ball scores, multi-camera streams and live chat.',
    images: ['/icon-512.png'],
  },
  alternates: { canonical: BASE_URL },
  other: {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Pragma': 'no-cache',
  },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Gullycast',
  url: BASE_URL,
  description: 'Live cricket streaming with real-time ball-by-ball scores, multi-camera streams and live chat.',
  potentialAction: {
    '@type': 'SearchAction',
    target: { '@type': 'EntryPoint', urlTemplate: `${BASE_URL}/?q={search_term_string}` },
    'query-input': 'required name=search_term_string',
  },
};

export const viewport: Viewport = {
  themeColor: '#142038',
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
      className={`${gcDisplay.variable} ${gcBody.variable} ${geistMono.variable} ${gcAnton.variable} ${gclDisplay.variable} ${gclBody.variable} ${landingSans.variable} ${gcSerif.variable} h-full antialiased`}
    >
      <head>
        {/* apply the saved theme and frost preference before first paint — every page, no flash */}
        <script
          dangerouslySetInnerHTML={{
            __html: "try{var t=localStorage.getItem('gc-theme');if(t==='daylight'||t==='dark'){document.documentElement.dataset.theme=t}var f=localStorage.getItem('gc-frost');var lowEnd=(navigator.deviceMemory&&navigator.deviceMemory<=2)||(navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=2)||(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);document.documentElement.dataset.frost=(f==='off'||(!f&&lowEnd))?'off':'on';var sp=localStorage.getItem('gc-splash-theme')==='daylight'?'daylight':'dusk';var p=location.pathname||'/';var skip=p.indexOf('/auth/')===0||p.indexOf('/admin')===0||/\\/score\\/?$/.test(p);var force=/(?:[?&])splash=1(?:&|$)/.test(location.search||'');var mob=window.matchMedia&&window.matchMedia('(max-width: 1024px)').matches;if(force||(!skip&&mob)){document.documentElement.dataset.gcSplashBoot=sp;setTimeout(function(){delete document.documentElement.dataset.gcSplashBoot},4000)}}catch(e){}",
          }}
        />
        {/* <head>'s viewport and manifest links come from Next.js typed exports */}
        {/* warm the TLS handshake for the map tiles while other assets load */}
        <link rel="preconnect" href="https://tiles.openfreemap.org" crossOrigin="" />
        <link rel="dns-prefetch" href="https://tiles.openfreemap.org" />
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
