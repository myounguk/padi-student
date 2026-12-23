/* ─────────────────────────────────────────────────────────────
 * 스쿠버홀릭 제주 · PADI 학생기록파일 (기밀사항) — 설정 파일
 *
 * Google 시트 연동 방법
 *   1) Google 시트 → 확장 프로그램 → Apps Script 에 apps-script/Code.gs 를 붙여넣고
 *      "웹 앱"으로 배포합니다. (자세한 순서: SETUP.md)
 *   2) 배포 후 받은 웹 앱 URL(…/exec 로 끝남)을 아래 따옴표 안에 그대로 붙여넣습니다.
 *      예) APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycb....../exec"
 *   3) 이 파일을 저장(커밋)하면 웹앱에 반영됩니다.
 *
 * ⚠ 이 파일에는 시트 ID·비밀번호·개인정보를 절대 적지 마세요.
 *    비워 두면 서버로 전송하지 않고 "데모(미리보기) 모드"로만 동작합니다.
 * ───────────────────────────────────────────────────────────── */
window.APP_CONFIG = {
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbzWGOar5H-QmF8HPZRk8dzdD2jBLm4PWW1rhI-Na1-40IMu06VOT8i77-D6iVk04BUOgw/exec"
};
