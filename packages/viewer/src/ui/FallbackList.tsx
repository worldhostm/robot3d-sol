import { PartTree } from './PartTree.js';

/**
 * WebGL 미지원·저사양·로드 실패 폴백 (계획서 4.3).
 * 썸네일 + 트리 + 패널만으로 모든 정보에 접근할 수 있게 한다. 360° 이미지 시퀀스는 2단계.
 */
export function FallbackList({ thumbUrl, reason, panel }: { thumbUrl: string | null; reason: string; panel: React.ReactNode }) {
  return (
    <div className="rl-fallback" data-testid="fallback">
      <div className="rl-fallback-main">
        <div className="rl-fallback-thumb">
          {thumbUrl ? <img src={thumbUrl} alt="로봇 썸네일" /> : <div className="rl-fallback-placeholder">3D 미리보기 없음</div>}
          <p className="rl-muted">{reason} 트리에서 부품을 선택해 정보를 확인하세요.</p>
        </div>
        <PartTree />
      </div>
      {panel}
    </div>
  );
}
