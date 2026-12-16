import Link from 'next/link';

/**
 * 랜딩 페이지: 현재 구현된 범위(0단계 프로토타입 + 1단계 S1 API)를 설명한다.
 * 1단계 S3에서 S-01 탐색 홈으로 바뀌기 전까지의 임시 메인.
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4100';
const REPO_URL = 'https://github.com/worldhostm/robot3d-sol';

const STAGES = [
  { name: '0단계', label: '프로토타입 P0~P3', status: 'done', note: '뷰어·샘플 로봇·E2E' },
  { name: 'S1', label: 'API 기반·Auth·조직·카탈로그', status: 'done', note: '통합 테스트 26건' },
  { name: 'S2', label: '변환·경량화 워커, 모델 업로드', status: 'next', note: '다음 스프린트' },
  { name: 'S3', label: '매핑 편집기, 공개 탐색·검색 화면', status: 'todo', note: '' },
  { name: 'S4', label: '실물 층·엑셀 연동·사용량 API', status: 'todo', note: '' },
  { name: 'S5', label: '내 설비·QR·정비 기록', status: 'todo', note: '' },
  { name: 'S6', label: 'STEP 변환·비교·출시 점검', status: 'todo', note: '' },
] as const;

const VIEWER_FEATURES = [
  { title: '선택 단위 드릴다운', body: '첫 클릭은 상위 어셈블리, 같은 곳을 다시 누르면 하위 부품으로 내려간다. BVH 레이캐스트로 19만 삼각형에서도 즉시 반응.' },
  { title: '분해도', body: '슬라이더로 부품을 설계된 방향·거리만큼 벌리고(400ms 애니메이션), 점선 가이드로 원위치를 표시한다. 조립 순서 번호 포함.' },
  { title: '상태 오버레이', body: '내 설비 모드에서 부품을 잔여 수명 색(정상·주의·교체·미상)으로 덮고, 패널에 시리얼·누적 사용량·예상 교체일을 보여준다.' },
  { title: '격리·숨김·맞추기', body: '선택 부품만 보기, 가리는 부품 숨기기, 더블클릭으로 카메라 맞추기. 공유 재질 교체로 수백 메시도 한 번에.' },
  { title: '고해상도 교체', body: '전체는 0.8 MB 경량 GLB로 먼저 띄우고, 선택한 상위 어셈블리만 고해상도 서브트리로 바꿔 끼운다.' },
  { title: 'URL 공유 상태', body: '선택 부품·모드·분해 비율·카메라를 쿼리로 인코딩한다. 링크를 열면 같은 각도·같은 부품이 선택된 채 열린다.' },
  { title: '트리 ↔ 3D 연동', body: '부품 트리 검색·클릭이 3D 선택과 양방향으로 맞물린다. 모바일은 트리 시트·하단 패널 시트·컴팩트 툴바.' },
  { title: '접근성·폴백', body: '단축키(E 분해, I 격리, H 숨김, F 맞추기), 포커스 관리, WebGL 불가 환경은 부품 목록 모드로 대체.' },
];

const API_GROUPS = [
  { title: '인증', items: ['이메일·비밀번호 가입/로그인(scrypt)', '액세스 JWT 15분 + 리프레시 쿠키 회전·재사용 탐지', 'refresh/logout Origin 검증'] },
  { title: '조직·권한', items: ['조직 생성·설정(상태 임계값)', '초대 링크 7일·수락·회수, 역할 VIEWER < MAINTAINER < ORG_ADMIN', '마지막 관리자 보호, 비소속 조직은 404', 'API 키 발급(1회 노출, 해시 저장)'] },
  { title: '카탈로그(플랫폼 관리자)', items: ['분류 트리(경로 물리화, 이름 변경 전파)', '부품 모델 CRUD·숫자 사양·문서·호환/대체', '로봇 모델 CRUD', '커서 페이지네이션·검색·분류 필터'] },
  { title: '공개 조회', items: ['/parts/:partNumber (호환 로봇·대체품 포함)', '/parts/:partNumber/robots (게시 버전의 장착 위치)', '/robot-models, /categories(캐시 5분)', '문서 서명 URL, ORG 가시성은 소속원만'] },
  { title: '공통 기반', items: ['Prisma 스키마 전체(조직~실물~사용량~잡~감사)', '오류 봉투 { error, requestId }, 멱등성 키, 감사 로그', 'R2 presign(스텁 전환 가능), 환경 변수 검증', '시드: 관리자·데모 조직·부품 26종·로봇 1종·실물 1대'] },
];

const METRICS = [
  { value: '1.0초', label: 'low.glb 로드 (목표 3초)' },
  { value: '7~250ms', label: '클릭 → 패널 (목표 0.5초)' },
  { value: '0.80 MB', label: '경량 GLB (19만 삼각형)' },
  { value: '3.4 MB', label: '고해상도 합계 (목표 ≤ 8 MB)' },
  { value: '40 / 26 / 27', label: '노드 · 부품 모델 · 실물 부품' },
  { value: '9 · 26', label: 'E2E · API 통합 테스트' },
];

const STACK = ['Next.js 15.5', 'React 19', 'three 0.187 · R3F 9', 'drei · postprocessing · three-mesh-bvh', 'zustand', 'zod 4', 'NestJS 11', 'Prisma 6 · PostgreSQL 16', 'gltf-transform · meshoptimizer', 'Vitest · Playwright', 'Turborepo · pnpm'];

const DOCS = [
  { name: '서비스 기획서', path: 'docs/로봇·부품 3D 탐색 서비스 기획서.md' },
  { name: '개발 기획 및 구현 계획서', path: 'docs/로봇·부품 3D 탐색 서비스 개발 기획 및 구현 계획서.md' },
  { name: 'ADR-0001 버전 고정', path: 'docs/adr/0001-s0-version-pins.md' },
  { name: 'ADR-0002 0단계 구현 결정', path: 'docs/adr/0002-stage0-implementation-decisions.md' },
  { name: 'ADR-0003 S1 API 결정', path: 'docs/adr/0003-s1-api-decisions.md' },
];

export default function Home() {
  return (
    <main className="landing">
      <header className="landing-nav">
        <span className="landing-logo">RoboLens</span>
        <nav>
          <a href="#viewer">뷰어</a>
          <a href="#api">API</a>
          <a href="#roadmap">로드맵</a>
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
      </header>

      <section className="hero">
        <div className="hero-text">
          <p className="eyebrow">0단계 프로토타입 · 1단계 S1 완료</p>
          <h1>
            로봇을 브라우저에서 돌려보고,
            <br />
            부품을 누르면 정보와 상태가 뜬다
          </h1>
          <p className="lead">
            RoboLens는 로봇·부품을 3D로 탐색하는 서비스다. 카탈로그 정보(모델 단위)와 실물 정보(시리얼 단위)를 분리해, 같은 3D 위에 제원과 잔여 수명을 함께
            보여준다. 아래는 지금까지 구현된 범위다.
          </p>
          <div className="cta">
            <Link className="btn primary" href="/proto">
              3D 데모 열기
            </Link>
            <Link className="btn" href="/proto?unit=1&overlay=1">
              내 설비 모드(상태 오버레이)
            </Link>
            <a className="btn ghost" href={`${API_URL}/api/docs`} target="_blank" rel="noreferrer">
              API 문서(Swagger)
            </a>
          </div>
          <p className="hint">샘플: 6축 로봇팔 RL-6AX-20 + GP-86 평행 그리퍼. 드래그로 회전, 휠로 확대, 부품을 클릭하면 패널이 열린다.</p>
        </div>
        <div className="hero-preview">
          <iframe title="RoboLens 3D 데모 미리보기" src="/proto" loading="lazy" />
          <Link href="/proto?part=gripper-body" className="preview-open">
            전체 화면으로 열기 ↗
          </Link>
        </div>
      </section>

      <section className="metrics" aria-label="측정값">
        {METRICS.map((m) => (
          <div key={m.label} className="metric">
            <strong>{m.value}</strong>
            <span>{m.label}</span>
          </div>
        ))}
      </section>

      <section id="viewer" className="block">
        <h2>3D 뷰어 (packages/viewer)</h2>
        <p className="sub">GLB에는 노드 식별자만 굽고, 노드↔부품 매핑과 요약 정보는 서버 매니페스트로 분리한다. 매니페스트만 바꾸면 3D를 다시 만들지 않아도 된다.</p>
        <ul className="cards">
          {VIEWER_FEATURES.map((f) => (
            <li key={f.title}>
              <h3>{f.title}</h3>
              <p>{f.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="api" className="block">
        <h2>API (apps/api)</h2>
        <p className="sub">
          NestJS + Prisma. 기본 경로 <code>{API_URL}/api/v1</code>. 요청 스키마·enum·오류 코드는 <code>packages/shared</code>에서 웹과 공유한다.
        </p>
        <div className="api-grid">
          {API_GROUPS.map((g) => (
            <div key={g.title} className="api-group">
              <h3>{g.title}</h3>
              <ul>
                {g.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <details className="seed">
          <summary>로컬 시드 계정</summary>
          <table>
            <tbody>
              <tr>
                <th>플랫폼 관리자</th>
                <td>
                  <code>admin@robolens.local</code> / <code>admin-1234!!</code>
                </td>
              </tr>
              <tr>
                <th>데모 조직 demo-factory</th>
                <td>
                  <code>admin@demo.local</code>(ORG_ADMIN) · <code>maint@demo.local</code>(MAINTAINER) · <code>viewer@demo.local</code>(VIEWER) / <code>demo-1234!!</code>
                </td>
              </tr>
            </tbody>
          </table>
        </details>
      </section>

      <section id="roadmap" className="block">
        <h2>로드맵</h2>
        <p className="sub">개발 기획 및 구현 계획서 13장. 0단계 4주 + 1단계 S1~S6 각 2주.</p>
        <ol className="stages">
          {STAGES.map((s) => (
            <li key={s.name} className={`stage ${s.status}`}>
              <span className="stage-name">{s.name}</span>
              <span className="stage-label">{s.label}</span>
              <span className="stage-note">{s.status === 'done' ? `완료 · ${s.note}` : s.status === 'next' ? s.note : '예정'}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="block two-col">
        <div>
          <h2>기술 스택</h2>
          <ul className="chips">
            {STACK.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
        <div>
          <h2>문서</h2>
          <ul className="docs">
            {DOCS.map((d) => (
              <li key={d.path}>
                <a href={`${REPO_URL}/blob/main/${encodeURI(d.path)}`} target="_blank" rel="noreferrer">
                  {d.name}
                </a>
                <span>{d.path}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="landing-footer">
        <span>RoboLens · 2026</span>
        <span>
          웹 :3100 · API :4100 · PostgreSQL :5435 ·{' '}
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            worldhostm/robot3d-sol
          </a>
        </span>
      </footer>
    </main>
  );
}
