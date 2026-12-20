/// <reference types="node" />

// E2E가 띄우고 접속하는 Expo 웹 서버의 포트와 origin. 기본은 8081(`npm run web`과 같은 포트)이고,
// 8081을 다른 프로젝트의 개발 서버가 쓰고 있으면 `E2E_PORT=8083 npm run e2e`처럼 다른 포트로 돌린다.
// 그 서버를 재사용하면 엉뚱한 앱을 검사하게 된다(2026-12-10, 다른 프로젝트의 expo가 8081을 쓰던 사례).
// playwright.config.ts(baseURL·webServer)와 fixtures.ts(AC-17.2 허용 origin)가 같은 값을 쓰도록 여기에만 둔다.

/** 포트 문자열이 1~65535 정수가 아니면 설정 오류로 바로 멈춘다(엉뚱한 주소로 조용히 접속하지 않게) */
function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw === "") return 8081;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`E2E_PORT는 1~65535 정수여야 한다: ${raw}`);
  }
  return port;
}

export const E2E_PORT = parsePort(process.env.E2E_PORT);

/** 개발 서버 주소(http) */
export const E2E_ORIGIN = `http://localhost:${E2E_PORT}`;

/** Metro HMR 소켓 주소(ws) */
export const E2E_WS_ORIGIN = `ws://localhost:${E2E_PORT}`;
