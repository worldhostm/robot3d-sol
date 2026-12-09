'use client';
import dynamic from 'next/dynamic';

// 뷰어는 WebGL·window를 쓰므로 SSR에서 제외한다 (계획서 4.1).
const ProtoViewer = dynamic(() => import('./ProtoViewer').then((m) => m.ProtoViewer), {
  ssr: false,
  loading: () => <div className="proto-bar">0단계 프로토타입 불러오는 중…</div>,
});

export default function ProtoPage() {
  return <ProtoViewer />;
}
