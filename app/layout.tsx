import './globals.css';
import './polish.css';
import { TipsRoot } from './tips';
import type { ReactNode } from 'react';

export const metadata = {
  title: 'DNR Agent v2 · policy-controlled post-purchase agent',
  description: 'A tool-calling agent for "delivered but not received" claims. The LLM gathers evidence and explains; deterministic code decides. Synthetic data, simulated refunds.',
};

const CSP = "default-src 'self'; connect-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Public page is static and replay-only: connections may only go back to this origin (no model, no third party). */}
        {process.env.NODE_ENV === 'production' && <meta httpEquiv="Content-Security-Policy" content={CSP} />}
        <link rel="icon" href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/favicon.svg`} type="image/svg+xml" />
      </head>
      <body>{children}<TipsRoot /></body>
    </html>
  );
}
