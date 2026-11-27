import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const geistSans = localFont({
  src: './fonts/GeistVF.woff',
  variable: '--font-geist-sans',
  weight: '100 900',
});

const geistMono = localFont({
  src: './fonts/GeistMonoVF.woff',
  variable: '--font-geist-mono',
  weight: '100 900',
});

export const metadata: Metadata = {
  title: 'LOCALDRAW — Precision Raffle & Lucky Draw Engine | Lucky Draw Modern System',
  description:
    'LOCALDRAW: Precision Raffle & Lucky Draw Engine. 100% Local. Sistem undian acara modern berbasis infrastruktur cache lokal browser (IndexedDB) tanpa server database eksternal.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className={`${geistSans.variable} ${geistMono.variable} dark`}>
      <body className="font-sans antialiased bg-[#09090B] text-zinc-100 selection:bg-orange-500/30 selection:text-orange-200">
        {children}
      </body>
    </html>
  );
}
