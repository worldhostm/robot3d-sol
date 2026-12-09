import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RoboLens',
  description: '로봇·부품 3D 탐색 서비스',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
