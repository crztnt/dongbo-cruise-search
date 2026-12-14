import { chromium } from 'playwright';

/**
 * 헤드리스 Chromium 하나를 재사용한다. (탐지 회피 설정 없음)
 * 실행에 실패하거나 브라우저가 죽으면(disconnected) 다음 호출에서 다시 띄운다.
 * @param {() => Promise<import('playwright').Browser>} launch
 */
export function createBrowserProvider(launch) {
  let current = null;

  function getBrowser() {
    if (!current) {
      const p = launch().then((b) => {
        b.on?.('disconnected', () => { if (current === p) current = null; });
        return b;
      });
      p.catch(() => { if (current === p) current = null; });
      current = p;
    }
    return current;
  }

  async function closeBrowser() {
    if (!current) return;
    const p = current;
    current = null;
    const b = await p.catch(() => null);
    await b?.close();
  }

  return { getBrowser, closeBrowser };
}

const shared = createBrowserProvider(() => chromium.launch({ headless: true }));
export const getBrowser = shared.getBrowser;
export const closeBrowser = shared.closeBrowser;
