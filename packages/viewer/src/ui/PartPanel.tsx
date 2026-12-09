import type { PanelContext } from '../types.js';
import { STATUS_LABEL } from './PartTree.js';

/**
 * 기본 부품 정보 패널 (기획서 S-04). 앱이 renderPanel을 주면 이 컴포넌트 대신 그것을 쓴다.
 * 탭: 개요(카탈로그) · 실물 상태(실물 있을 때만) · 이력 · 문서. 탭은 선택이 바뀌어도 유지된다.
 */
export function PartPanel({ ctx, partHref }: { ctx: PanelContext; partHref?: (pn: string) => string }) {
  const { node, breadcrumb, part, unit, activeTab, setActiveTab } = ctx;
  const tabs: Array<{ id: PanelContext['activeTab']; label: string; show: boolean }> = [
    { id: 'overview', label: '개요', show: true },
    { id: 'unit', label: '실물 상태', show: !!unit },
    { id: 'history', label: '이력', show: true },
    { id: 'docs', label: '문서', show: true },
  ];
  const visibleTabs = tabs.filter((t) => t.show);
  const tab = visibleTabs.some((t) => t.id === activeTab) ? activeTab : 'overview';

  return (
    <aside className="rl-panel" role="complementary" aria-label="부품 정보" data-testid="part-panel">
      <header className="rl-panel-header">
        <div className="rl-panel-title">
          <h2 data-testid="panel-name">{node.name}</h2>
          {node.partNumber ? <code className="rl-panel-pn">{node.partNumber}</code> : <span className="rl-panel-pn rl-muted">어셈블리</span>}
          {part?.category.length ? <span className="rl-badge">{part.category[part.category.length - 1]}</span> : null}
          {unit ? <span className={`rl-badge rl-badge-${unit.status.toLowerCase()}`}>{STATUS_LABEL[unit.status]}</span> : null}
        </div>
        <button type="button" className="rl-icon-btn" aria-label="닫기" onClick={ctx.close}>
          ✕
        </button>
      </header>
      <nav className="rl-breadcrumb" aria-label="어셈블리 경로">
        {breadcrumb.map((b, i) => (
          <span key={b.id}>
            {i > 0 ? <span className="rl-muted"> › </span> : null}
            {i < breadcrumb.length - 1 ? (
              <button type="button" className="rl-link" onClick={() => ctx.select(b.id)}>
                {b.name}
              </button>
            ) : (
              <span>{b.name}</span>
            )}
          </span>
        ))}
      </nav>
      <div className="rl-tabs" role="tablist">
        {visibleTabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            className={`rl-tab${tab === t.id ? ' is-active' : ''}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="rl-panel-body" role="tabpanel">
        {tab === 'overview' ? <Overview ctx={ctx} /> : null}
        {tab === 'unit' && unit ? <UnitTab unit={unit} /> : null}
        {tab === 'history' ? <p className="rl-muted">점검·교체·고장 기록은 1단계(S-09)에서 제공됩니다.</p> : null}
        {tab === 'docs' ? (
          <p className="rl-muted">{part ? `문서 ${part.docCount}건 (데이터시트·매뉴얼·도면) — 1단계에서 미리보기 제공` : '등록된 문서 없음'}</p>
        ) : null}
      </div>
      <footer className="rl-panel-actions">
        <button type="button" className={`rl-btn${ctx.isolated ? ' is-active' : ''}`} onClick={ctx.isolate} aria-pressed={ctx.isolated}>
          이 부품만 보기
        </button>
        {node.partNumber && partHref ? (
          <a className="rl-btn" href={partHref(node.partNumber)}>
            부품 상세
          </a>
        ) : null}
        <button type="button" className="rl-btn" disabled title="2단계">
          비교함 담기
        </button>
      </footer>
    </aside>
  );
}

function Overview({ ctx }: { ctx: PanelContext }) {
  const { part, breadcrumb } = ctx;
  if (!part) {
    return (
      <div>
        <p className="rl-muted">어셈블리입니다. 안을 다시 클릭하면 한 단계 아래 부품이 선택됩니다.</p>
        <dl className="rl-dl">
          <dt>소속 경로</dt>
          <dd>{breadcrumb.map((b) => b.name).join(' › ')}</dd>
        </dl>
      </div>
    );
  }
  return (
    <div>
      {part.summary ? <p className="rl-summary">{part.summary}</p> : null}
      {part.keySpecs.length ? (
        <dl className="rl-dl rl-specs">
          {part.keySpecs.map((k) => (
            <div key={k.label}>
              <dt>{k.label}</dt>
              <dd>
                {k.value}
                {k.unit ? <span className="rl-unit"> {k.unit}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <dl className="rl-dl">
        <dt>분류</dt>
        <dd>{part.category.join(' › ') || <span className="rl-muted">미등록</span>}</dd>
        <dt>소속 어셈블리</dt>
        <dd>{breadcrumb.slice(0, -1).map((b) => b.name).join(' › ') || '-'}</dd>
        <dt>제조사</dt>
        <dd>{part.maker || <span className="rl-muted">미등록</span>}</dd>
      </dl>
    </div>
  );
}

const fmtDate = (iso: string | null) => (iso ? iso.slice(0, 10) : '미등록');
const fmtNum = (n: number) => n.toLocaleString('ko-KR');

function UnitTab({ unit }: { unit: NonNullable<PanelContext['unit']> }) {
  const pct = unit.remainingPct;
  return (
    <div>
      <dl className="rl-dl">
        <dt>시리얼</dt>
        <dd>
          <code>{unit.serial}</code>
        </dd>
        <dt>제조일</dt>
        <dd>{fmtDate(unit.manufacturedAt)}</dd>
        <dt>설치일</dt>
        <dd>{fmtDate(unit.installedAt)}</dd>
        <dt>누적 사용량</dt>
        <dd>{unit.latestUsage ? `${fmtNum(unit.latestUsage.value)} · 수신 ${fmtDate(unit.latestUsage.at)}` : <span className="rl-muted">사용량 데이터 없음</span>}</dd>
      </dl>
      <div className="rl-gauge-wrap">
        <div className="rl-gauge-label">
          <span>잔여 수명</span>
          <strong data-testid="remaining-pct">{pct === null ? '—' : `${pct}%`}</strong>
        </div>
        {pct !== null ? (
          <div className="rl-gauge" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="잔여 수명">
            <div className={`rl-gauge-fill rl-gauge-${unit.status.toLowerCase()}`} style={{ width: `${pct}%` }} />
          </div>
        ) : (
          <p className="rl-muted">
            {unit.installedAt
              ? `사용량 데이터 없음 · 설치 후 ${Math.floor((Date.now() - new Date(unit.installedAt).getTime()) / 86_400_000)}일`
              : '정격 수명 미등록'}
          </p>
        )}
        {unit.estimatedReplaceAt ? <p className="rl-muted">예상 교체 {unit.estimatedReplaceAt.slice(0, 7)}</p> : null}
      </div>
    </div>
  );
}
