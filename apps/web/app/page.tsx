import Link from 'next/link';

export default function Home() {
  return (
    <main className="home">
      <h1>RoboLens</h1>
      <p>로봇과 부품을 브라우저에서 3D로 돌려보고, 부품을 누르면 카탈로그 정보와 실물 상태가 바로 뜨는 탐색 서비스.</p>
      <p>
        0단계 프로토타입: <Link href="/proto">/proto</Link> (샘플 6축 로봇팔 + 평행 그리퍼) ·{' '}
        <Link href="/proto?unit=1&overlay=1">내 설비 진입(상태 오버레이)</Link>
      </p>
      <p>1단계 화면(S-01~S-09, A-01~A-03)은 개발 기획 및 구현 계획서 13.2 스프린트 순서로 추가된다.</p>
    </main>
  );
}
