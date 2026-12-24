// 배경 고르기: WebGL 이 되면 3D 등대(curation-scene3d.js), 안 되거나 받지 못하면 2D 그림(curation-scene.js).
import { mountScene } from './curation-scene.js';
import { mountScene3d } from './curation-scene3d.js';

const hasWebGL = (win) => {
  try { return Boolean(win.WebGLRenderingContext && win.document.createElement('canvas').getContext('webgl2')); } catch { return false; }
};

export async function mountScenery(canvas, host, {
  win = window, supportsWebGL = hasWebGL, loadThree = () => import('./vendor/three.module.min.js'),
  flat = (c, h) => mountScene(c, h, win),
} = {}) {
  if (supportsWebGL(win)) {
    try {
      const THREE = await loadThree();
      mountScene3d(canvas, host, THREE, win);
      return;
    } catch { /* 아래 2D 그림으로 돌아간다. 이미 WebGL 을 쓴 canvas 는 2D 로 못 쓰므로 새로 만든다 */
      const fresh = canvas.cloneNode(false);
      canvas.replaceWith(fresh);
      canvas = fresh;
    }
  }
  flat(canvas, host);
}
