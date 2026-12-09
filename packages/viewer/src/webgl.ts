/** WebGL 지원·저사양 판정 (계획서 4.3 폴백). SSR에서는 'unknown'. */
export type WebGLSupport = 'ok' | 'low' | 'none' | 'unknown';

export function detectWebGL(): WebGLSupport {
  if (typeof document === 'undefined') return 'unknown';
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ??
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return 'none';
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const loseCtx = gl.getExtension('WEBGL_lose_context');
    loseCtx?.loseContext();
    return maxTex < 4096 ? 'low' : 'ok';
  } catch {
    return 'none';
  }
}
