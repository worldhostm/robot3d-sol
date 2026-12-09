import { useViewerStore } from '../store.js';
import { STATUS_LABEL } from './PartTree.js';

/** 호버 툴팁: 클릭하면 선택될 부품의 이름 */
export function HoverTooltip() {
  const hoverNodeId = useViewerStore((s) => s.hoverNodeId);
  const hoverScreen = useViewerStore((s) => s.hoverScreen);
  const index = useViewerStore((s) => s.index);
  if (!hoverNodeId || !hoverScreen) return null;
  const n = index.byId.get(hoverNodeId);
  if (!n) return null;
  return (
    <div className="rl-tooltip" style={{ left: hoverScreen.x + 12, top: hoverScreen.y + 12 }} role="status">
      {n.name}
      {n.partNumber ? <span className="rl-muted"> · {n.partNumber}</span> : null}
    </div>
  );
}

/** 캔버스 하단 얇은 진행 바 (기획서 S-03 로딩) */
export function LoadingBar() {
  const low = useViewerStore((s) => s.loading.low);
  const progress = useViewerStore((s) => s.loading.lowProgress);
  const hi = useViewerStore((s) => s.loading.hi);
  const hiLoading = Object.values(hi).some((v) => v === 'loading');
  if (low === 'done' && !hiLoading) return null;
  const pct = low === 'done' ? 100 : Math.round(progress * 100);
  return (
    <div className="rl-loading" aria-live="polite" data-testid="loading-bar" data-state={low}>
      <div className="rl-loading-fill" style={{ width: `${low === 'done' ? 100 : Math.max(4, pct)}%` }} />
      <span className="rl-loading-text">{low === 'done' ? '고해상도 불러오는 중' : `모델 불러오는 중 ${pct}%`}</span>
    </div>
  );
}

/** 상태 색상 범례 (좌하단, 내 설비 진입 시) */
export function Legend() {
  const hasUnit = useViewerStore((s) => !!s.unitStatus);
  const overlayOn = useViewerStore((s) => s.overlayOn);
  const setOverlay = useViewerStore((s) => s.setOverlay);
  if (!hasUnit) return null;
  return (
    <div className="rl-legend">
      <label>
        <input type="checkbox" checked={overlayOn} onChange={(e) => setOverlay(e.target.checked)} /> 상태 색상
      </label>
      {overlayOn ? (
        <ul>
          <li>
            <span className="rl-dot rl-dot-ok" /> {STATUS_LABEL.OK} (80% 이상)
          </li>
          <li>
            <span className="rl-dot rl-dot-warn" /> {STATUS_LABEL.WARN} (20~80%)
          </li>
          <li>
            <span className="rl-dot rl-dot-replace" /> {STATUS_LABEL.REPLACE} (20% 미만)
          </li>
        </ul>
      ) : null}
    </div>
  );
}

export function HelpOverlay() {
  const open = useViewerStore((s) => s.helpOpen);
  const setHelpOpen = useViewerStore((s) => s.setHelpOpen);
  if (!open) return null;
  const rows: Array<[string, string]> = [
    ['클릭', '부품 선택 (큰 단위부터, 다시 클릭하면 한 단계 아래)'],
    ['더블클릭', '선택한 부품에 카메라 맞추기'],
    ['Alt+클릭 · 길게 누르기', '상위 어셈블리 선택'],
    ['왼쪽 드래그 / 한 손가락', '회전'],
    ['오른쪽 드래그 / 두 손가락', '이동'],
    ['휠 / 핀치', '확대·축소'],
    ['F', '시점 초기화'],
    ['E', '분해 토글'],
    ['I', '이 부품만 보기'],
    ['H', '선택 부품 숨기기'],
    ['Esc', '선택 해제'],
    ['?', '이 안내'],
  ];
  return (
    <div className="rl-help" role="dialog" aria-label="단축키 안내" onClick={() => setHelpOpen(false)}>
      <div className="rl-help-card" onClick={(e) => e.stopPropagation()}>
        <h3>조작·단축키</h3>
        <table>
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k}>
                <th>{k}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className="rl-btn" onClick={() => setHelpOpen(false)}>
          닫기
        </button>
      </div>
    </div>
  );
}

export function ErrorBanner() {
  const error = useViewerStore((s) => s.error);
  if (!error) return null;
  return (
    <div className="rl-error" role="alert">
      {error}
    </div>
  );
}
