/*******************************************************************************
 * 스쿠버홀릭 제주 · PADI 학생기록파일 (기밀사항) — Google Apps Script
 *
 * 사용 방법 (자세한 순서는 SETUP.md)
 *   1. divingtv.holic@gmail.com 계정으로 새 Google 스프레드시트를 엽니다.
 *   2. 확장 프로그램 → Apps Script → 이 파일(Code.gs) 전체를 붙여넣고 저장합니다.
 *   3. 배포 → 새 배포 → 웹 앱
 *        · 실행 계정: 나
 *        · 액세스 권한: 모든 사용자
 *      로 배포한 뒤, 나온 웹 앱 URL(…/exec)을 웹앱의 config.js 에 붙여넣습니다.
 *
 *   · 첫 제출 시 "학생기록" 시트가 없으면 헤더와 서식을 자동으로 만듭니다.
 *   · 증명사진은 Drive 폴더 "PADI_학생기록_증명사진"에 비공개(소유자 전용)로 저장합니다.
 *   · 시트에는 증명사진의 Drive 파일 URL 이 기록됩니다.
 *
 * ⚠ 개인정보(학생 기록·사진)를 이 코드 파일이나 저장소에 적지 마세요.
 ******************************************************************************/

/* ── 설정 ─────────────────────────────────────────────────────────────────── */
var SHEET_NAME = '학생기록';
var FOLDER_NAME = 'PADI_학생기록_증명사진';

/* (선택) 시트에 "바인딩"된 스크립트로 만들면 비워 두세요.
   시트에 연결되지 않은 독립 스크립트라면 아래에 스프레드시트 ID를 적으세요.
   예) var SPREADSHEET_ID = '1AbC...';  (시트 주소의 /d/ 와 /edit 사이 값) */
var SPREADSHEET_ID = '';

/* (선택) 증명사진 폴더를 미리 만들어 두었다면 폴더 ID를 적으세요.
   비워 두면 이름이 FOLDER_NAME 인 폴더를 찾거나 없으면 자동으로 만듭니다. */
var FOLDER_ID = '';

var CODE_VERSION = '1.0.1';
var TIMEZONE = 'Asia/Seoul';
var PHOTO_MAX_BYTES = 10 * 1024 * 1024; /* 10MB */
var LOCK_WAIT_MS = 30000;

var HEADERS = [
  '제출일시', '접수ID', '성명(한글)', '영문 성명', '이메일', '생년월일', '주소', '연락처',
  '결혼여부', '성별', '직업', '소개한 사람', '비상연락인 성명', '관계', '비상 연락처',
  '비상 연락처 주소', '신장(cm)', '체중(kg)', '신발사이즈(mm)',
  '증명사진', '증명사진 원본파일명', '개인정보 수집·이용 동의', '동의 시각', '앱 버전'
];

var COLUMN_WIDTHS = {
  '제출일시': 165, '접수ID': 140, '성명(한글)': 100, '영문 성명': 150, '이메일': 210,
  '생년월일': 105, '주소': 300, '연락처': 130, '결혼여부': 80, '성별': 65,
  '직업': 120, '소개한 사람': 160, '비상연락인 성명': 120, '관계': 90, '비상 연락처': 130,
  '비상 연락처 주소': 300, '신장(cm)': 85, '체중(kg)': 85, '신발사이즈(mm)': 110,
  '증명사진': 230, '증명사진 원본파일명': 180, '개인정보 수집·이용 동의': 150,
  '동의 시각': 180, '앱 버전': 80
};

/* ── GET: 상태 확인 ───────────────────────────────────────────────────────── */
function doGet() {
  return jsonOutput_({
    ok: true,
    service: 'SCUBAHOLIC PADI Student Record',
    version: CODE_VERSION,
    time: nowSeoul_()
  });
}

/* ── POST: 학생 기록 1건 저장 ─────────────────────────────────────────────── */
function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOutput_({ ok: false, error: '요청 본문이 비어 있습니다.' });
    }

    var data;
    try {
      data = JSON.parse(e.postData.contents);
    } catch (err) {
      return jsonOutput_({ ok: false, error: 'JSON 형식을 해석할 수 없습니다.' });
    }
    if (!data || typeof data !== 'object') {
      return jsonOutput_({ ok: false, error: '요청 형식이 올바르지 않습니다.' });
    }

    var invalid = validate_(data);
    if (invalid) return jsonOutput_({ ok: false, error: invalid });

    /* 동시 제출 충돌 방지 */
    lock.waitLock(LOCK_WAIT_MS);
    locked = true;

    var ss = getSpreadsheet_();
    var sheet = ensureSheet_(ss);

    var now = new Date();
    var timestamp = Utilities.formatDate(now, TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    var id = makeId_(now);

    /* 증명사진 저장 (비공개) */
    var photoUrl = '';
    var photoFile = '';
    if (data.photo && data.photo.dataBase64) {
      var saved = savePhoto_(data, now);
      photoUrl = saved.url;
      photoFile = saved.originalName;
    }

    var consentAt = '';
    if (data.consentAt) {
      var cDate = new Date(data.consentAt);
      if (!isNaN(cDate.getTime())) consentAt = Utilities.formatDate(cDate, TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
      else consentAt = String(data.consentAt);
    }

    var row = [
      timestamp,
      id,
      text_(data.nameKo),
      text_(data.nameEn),
      text_(data.email),
      text_(data.birthDate),
      text_(data.address),
      text_(data.phone),
      text_(data.maritalStatus),
      text_(data.gender),
      text_(data.job),
      text_(data.referrer),
      text_(data.emergencyName),
      text_(data.relation),
      text_(data.emergencyPhone),
      text_(data.emergencyAddress),
      num_(data.heightCm),
      num_(data.weightKg),
      num_(data.shoeMm),
      photoUrl,
      photoFile,
      data.consent === true ? '동의함' : '미동의',
      consentAt,
      data.meta && data.meta.appVersion ? text_(data.meta.appVersion) : ''
    ];

    sheet.appendRow(row);

    return jsonOutput_({
      ok: true,
      id: id,
      timestamp: timestamp,
      photoSaved: photoUrl ? true : false
    });
  } catch (err) {
    return jsonOutput_({
      ok: false,
      error: '저장 중 오류가 발생했습니다: ' + (err && err.message ? err.message : String(err))
    });
  } finally {
    if (locked) {
      try { lock.releaseLock(); } catch (ignore) {}
    }
  }
}

/* ── 검증 ─────────────────────────────────────────────────────────────────── */
function validate_(data) {
  var required = [
    ['nameKo', '성명(한글)'], ['nameEn', '영문 성명'], ['email', '이메일'],
    ['birthDate', '생년월일'], ['address', '주소'], ['phone', '연락처'],
    ['maritalStatus', '결혼여부'], ['gender', '성별'], ['job', '직업'],
    ['referrer', '소개한 사람'], ['emergencyName', '비상연락인 성명'],
    ['relation', '관계'], ['emergencyPhone', '비상 연락처'], ['emergencyAddress', '비상 연락처 주소']
  ];
  for (var i = 0; i < required.length; i++) {
    var key = required[i][0];
    if (data[key] === undefined || data[key] === null || String(data[key]).trim() === '') {
      return required[i][1] + ' 항목이 비어 있습니다.';
    }
  }
  if (!/^[^\s@]+@[^\s@]+[.][A-Za-z]{2,}$/.test(String(data.email).trim())) {
    return '이메일 형식이 올바르지 않습니다.';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data.birthDate).trim())) {
    return '생년월일 형식이 올바르지 않습니다.';
  }
  var nums = [['heightCm', '신장'], ['weightKg', '체중'], ['shoeMm', '신발사이즈']];
  for (var j = 0; j < nums.length; j++) {
    var n = Number(data[nums[j][0]]);
    if (data[nums[j][0]] === '' || data[nums[j][0]] === null || !isFinite(n)) {
      return nums[j][1] + ' 값이 올바르지 않습니다.';
    }
  }
  if (data.consent !== true) return '개인정보 수집·이용 동의가 필요합니다.';
  if (data.photo && data.photo.dataBase64) {
    if (typeof data.photo.dataBase64 !== 'string') return '증명사진 데이터가 올바르지 않습니다.';
    var approxBytes = Math.floor(data.photo.dataBase64.replace(/\s/g, '').length * 3 / 4);
    if (approxBytes > PHOTO_MAX_BYTES) return '증명사진은 최대 10MB까지 저장할 수 있습니다.';
  }
  return '';
}

/* ── 스프레드시트·시트 준비 ───────────────────────────────────────────────── */
function getSpreadsheet_() {
  if (SPREADSHEET_ID) return SpreadsheetApp.openById(SPREADSHEET_ID);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('스프레드시트에 연결되지 않은 스크립트입니다. 시트의 [확장 프로그램 → Apps Script]에서 만들거나 SPREADSHEET_ID를 설정하세요.');
  }
  return ss;
}

function ensureSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  var needsHeader = false;
  if (sheet.getLastRow() === 0) {
    needsHeader = true;
  } else if (String(sheet.getRange(1, 1).getValue()).trim() === '') {
    needsHeader = true;
  }

  if (needsHeader) {
    var headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
    headerRange.setValues([HEADERS]);
    headerRange
      .setBackground('#0a3149')
      .setFontColor('#ffffff')
      .setFontWeight('bold')
      .setFontSize(11)
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle')
      .setWrap(true);
    sheet.setRowHeight(1, 40);
    sheet.setFrozenRows(1);

    for (var c = 0; c < HEADERS.length; c++) {
      var w = COLUMN_WIDTHS[HEADERS[c]] || 130;
      sheet.setColumnWidth(c + 1, w);
    }

    /* 데이터 영역 정렬·줄바꿈 기본값 */
    try {
      sheet.getRange(2, 1, sheet.getMaxRows() - 1, HEADERS.length)
        .setVerticalAlignment('middle')
        .setWrap(true);
      sheet.getRange(2, 1, sheet.getMaxRows() - 1, 1).setNumberFormat('@');
    } catch (ignore) {}
  }

  return sheet;
}

/* ── 증명사진 저장 ────────────────────────────────────────────────────────── */
function savePhoto_(data, now) {
  var folder = getPhotoFolder_();

  var raw = String(data.photo.dataBase64);
  var b64 = raw.replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
  if (!b64) throw new Error('증명사진 데이터가 비어 있습니다.');

  var bytes = Utilities.base64Decode(b64);
  if (bytes.length > PHOTO_MAX_BYTES) {
    throw new Error('증명사진은 최대 10MB까지 저장할 수 있습니다.');
  }

  var mime = String(data.photo.mimeType || 'image/jpeg').toLowerCase();
  if (mime !== 'image/jpeg' && mime !== 'image/png') mime = 'image/jpeg';
  var ext = mime === 'image/png' ? 'png' : 'jpg';

  /* 파일명: YYYYMMDD_이름_생년월일.jpg  (예: 20261223_홍길동_1990-05-12.jpg) */
  var ymd = Utilities.formatDate(now, TIMEZONE, 'yyyyMMdd');
  var safeName = sanitizePart_(data.nameKo) || '학생';
  var safeBirth = sanitizePart_(data.birthDate) || '생년월일';
  var base = [ymd, safeName, safeBirth].join('_');
  var fileName = base + '.' + ext;
  var n = 1;
  while (folder.getFilesByName(fileName).hasNext()) {
    n++;
    fileName = base + '_' + n + '.' + ext;
  }

  var blob = Utilities.newBlob(bytes, mime, fileName);
  var file = folder.createFile(blob);

  /* 소유자 전용(비공개)으로 고정 */
  try { file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (ignore) {}
  try { folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (ignore) {}
  try { file.setDescription('스쿠버홀릭 제주 PADI 학생기록 증명사진 · ' + text_(data.nameKo)); } catch (ignore) {}

  return {
    url: file.getUrl(),
    fileName: fileName,
    originalName: text_(data.photo.originalFileName || data.photo.fileName) || fileName
  };
}

function getPhotoFolder_() {
  if (FOLDER_ID) return DriveApp.getFolderById(FOLDER_ID);
  var it = DriveApp.getFoldersByName(FOLDER_NAME);
  var folder;
  if (it.hasNext()) folder = it.next();
  else folder = DriveApp.createFolder(FOLDER_NAME);
  try { folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (ignore) {}
  return folder;
}

/* 파일 이름에 넣어도 되는 글자(한글·영문·숫자·하이픈)만 남깁니다.
   ※ 이 정규식에는 백슬래시 이스케이프를 쓰지 않습니다. (복사·붙여넣기 경로에서
     백슬래시가 사라지면 다른 뜻의 정규식이 될 수 있어 안전한 형태로 유지합니다.) */
function sanitizePart_(v) {
  return String(v === undefined || v === null ? '' : v)
    .trim()
    .replace(/[^가-힣A-Za-z0-9-]/g, '')
    .slice(0, 40);
}

/* ── 도우미 ───────────────────────────────────────────────────────────────── */
function makeId_(now) {
  var ymd = Utilities.formatDate(now, TIMEZONE, 'yyMMdd');
  var rand = Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
  return 'P' + ymd + '-' + rand;
}

function nowSeoul_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

function text_(v) {
  return v === undefined || v === null ? '' : String(v).trim();
}

function num_(v) {
  var n = Number(v);
  return isFinite(n) ? n : '';
}

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
