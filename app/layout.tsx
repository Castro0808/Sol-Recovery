import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'On3r SolRecovery — Solana Wallet Recovery & Contract Deployment Workbench',
  description:
    'Offline-first Solana wallet recovery workbench for BIP39 mnemonic derivation, Phantom and Solflare key export, contract deployment, and Node.js recovery script generation.',
  openGraph: {
    title: 'On3r SolRecovery — Solana Wallet Recovery & Contract Deployment Workbench',
    description:
      'Recover Solana keypairs locally from 12/24-word BIP39 seed phrases or Base58 private keys, export Phantom/Solflare formats, simulate program deployment rents, and generate Node.js sweep scripts.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'On3r SolRecovery — Solana Wallet Recovery & Contract Deployment Workbench',
    description:
      'Recover Solana keypairs locally from 12/24-word BIP39 seed phrases or Base58 private keys, export Phantom/Solflare formats, simulate program deployment rents, and generate Node.js sweep scripts.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="font-sans bg-[#F8FAFC] text-[#0F172A] antialiased selection:bg-[#CCFBF1] selection:text-[#0F766E]"
      >
        {children}
      </body>
    </html>
  );
}
