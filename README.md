# PADI 학생기록파일 (기밀사항) — 스쿠버홀릭 제주

스쿠버홀릭 제주점 PADI 교육 등록용 **학생기록파일** 웹앱입니다.
정적 웹앱(GitHub Pages)이며, 제출 내용은 운영자의 **비공개 Google 스프레드시트**와 **소유자 전용 Google Drive 폴더**에만 저장됩니다.

- 배포 주소: <https://myounguk.github.io/padi-student/>
- 이 저장소에는 **시트 URL·키·학생 개인정보가 전혀 들어 있지 않습니다.**

## Google 시트 연동 (처음 한 번)

[`SETUP.md`](SETUP.md) 를 따라 하세요. (약 3분)

1. Google 시트 → **확장 프로그램 → Apps Script** 에 [`apps-script/Code.gs`](apps-script/Code.gs) 붙여넣기
2. **웹 앱**으로 배포 (실행 계정: 나 / 액세스 권한: 모든 사용자)
3. 배포 URL(…/exec)을 [`config.js`](config.js) 의 `APPS_SCRIPT_URL` 에 붙여넣고 커밋

> URL을 비워 두면 웹앱은 **데모(미리보기) 모드**로 동작합니다. (서버 전송 없이 제출 요약·JSON·A4 인쇄/PDF만 확인)

## 구성 파일

| 파일 | 설명 |
| --- | --- |
| `index.html` | 양식 화면 (17개 항목 + 개인정보 동의 + 결과 화면 + A4 인쇄용 기록파일) |
| `style.css` | 오션 네이비/딥 블루 디자인, 모바일(iPhone Safari 390px) 우선, `@media print` A4 |
| `app.js` | 유효성 검사, 전화번호 자동 하이픈, 주소 동일 동기화, 증명사진 리사이즈(장변 1200px·JPEG 85%), 시트 전송 |
| `config.js` | Apps Script 웹 앱 URL 설정 (빈 값 = 데모 모드) |
| `manifest.json`, `icon-*.png`, `icon.svg` | 홈 화면에 추가(PWA)용 |
| `apps-script/Code.gs` | Google Apps Script — 시트 행 추가, 헤더 자동 생성, 증명사진 Drive 비공개 저장 |
| `SETUP.md` | 초보자용 3분 설정 안내 |

## 개인정보 보호 동작

- `localStorage` / `sessionStorage` 등에 학생 개인정보를 저장하지 않습니다. (제출 후 새로고침하면 사라짐)
- 결과 화면의 요약은 민감 정보를 가려 표시하고, A4 인쇄/PDF 원본에만 전체 내용이 출력됩니다.
- 증명사진은 Drive 폴더 `PADI_학생기록_증명사진` 에 `YYYYMMDD_이름_생년월일.jpg` 로 비공개 저장됩니다.
- 시트·Drive 폴더는 소유자 전용으로 유지하고, 웹 앱 링크는 학생에게만 전달하세요.
