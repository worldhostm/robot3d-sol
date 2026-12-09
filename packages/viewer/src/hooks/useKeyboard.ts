import { useEffect } from 'react';
import type { ViewerStore } from '../store.js';

/**
 * 단축키 (기획서 "키보드·접근성"): F 초기화, E 분해 토글, I 격리, H 숨기기, Esc 선택 해제, ? 안내.
 * M(측정)은 2단계. 입력 요소에 포커스가 있으면 무시한다.
 */
export function useKeyboard(store: ViewerStore, container: HTMLElement | null, enabled = true) {
  useEffect(() => {
    if (!enabled || !container) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const s = store.getState();
      switch (e.key) {
        case 'f':
        case 'F':
          s.requestCamera({ kind: 'reset' });
          break;
        case 'e':
        case 'E':
          s.toggleExplode();
          break;
        case 'i':
        case 'I':
          s.toggleIsolate();
          break;
        case 'h':
        case 'H':
          s.hideSelected();
          break;
        case 'Escape':
          if (s.helpOpen) s.setHelpOpen(false);
          else s.selectNode(null);
          break;
        case '?':
          s.setHelpOpen(!s.helpOpen);
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    container.addEventListener('keydown', onKey);
    return () => container.removeEventListener('keydown', onKey);
  }, [store, container, enabled]);
}
