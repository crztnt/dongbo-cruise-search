import { chromium } from 'playwright';

let browserPromise = null;

/** 헤드리스 Chromium 하나를 재사용한다. (탐지 회피 설정 없음) */
export function getBrowser() {
  if (!browserPromise) browserPromise = chromium.launch({ headless: true });
  return browserPromise;
}

export async function closeBrowser() {
  if (!browserPromise) return;
  const b = await browserPromise;
  browserPromise = null;
  await b.close();
}
