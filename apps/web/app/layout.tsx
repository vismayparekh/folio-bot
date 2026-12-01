import type { ReactNode } from 'react';
import './style.css';

export const metadata = { title: 'FolioBot', description: 'Ask about public GitHub projects.' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
