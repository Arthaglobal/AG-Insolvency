import type { ReactNode } from 'react';
import { ToastProvider } from '../components/ui';
import './globals.css';

export const metadata = {
  title: 'AG Insolvency',
  description: 'Case workspace for Indian corporate insolvency proceedings — an Artha Global product',
};

// Fonts load in the browser (with system fallbacks), so builds never depend on reaching Google Fonts.
const FONTS = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,600;8..60,700&display=swap';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
