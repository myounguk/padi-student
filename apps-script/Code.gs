/*******************************************************************************
 * 스쿠버홀릭 제주 · PADI 학생기록파일 + 필수 동의서 4종 — Google Apps Script
 * 버전 2.0.0
 *
 * 사용 방법 (자세한 순서는 SETUP.md)
 *   1. divingtv.holic@gmail.com 계정의 시트에서 확장 프로그램 → Apps Script 로 엽니다.
 *   2. 이 파일(Code.gs) 전체를 붙여넣고 저장합니다.
 *   3. 배포 → 배포 관리 → 편집 → 버전: 새 버전 → 배포 (URL 은 그대로).
 *
 *   · 첫 제출 시 "학생기록" 시트(24열 A~X)가 없으면 헤더와 서식을 만듭니다.
 *     ※ 기존 "학생기록" 시트가 있으면 그 내용과 서식은 절대 건드리지 않습니다.
 *   · 동의서 4종은 각각 별도 탭에 저장하고, 탭이 없으면 자동으로 만듭니다.
 *        건강진술서 / 안전수칙동의서 / 비에이전시고지 / 책임면제동의서
 *   · 증명사진과 전자서명 PNG 는 Drive 폴더 "PADI_학생기록_증명사진"에
 *     비공개(소유자 전용)로 저장합니다.
 *
 * ⚠ 개인정보(학생 기록·사진·서명)를 이 코드 파일이나 저장소에 적지 마세요.
 ******************************************************************************/

/* ── 설정 ─────────────────────────────────────────────────────────────────── */
var SHEET_NAME = '학생기록';
var FOLDER_NAME = 'PADI_학생기록_증명사진';

/* (선택) 시트에 "바인딩"된 스크립트로 만들면 비워 두세요.
   시트에 연결되지 않은 독립 스크립트라면 아래에 스프레드시트 ID를 적으세요.
   예) var SPREADSHEET_ID = '1AbC...';  (시트 주소의 /d/ 와 /edit 사이 값) */
var SPREADSHEET_ID = '';

/* (선택) 증명사진·서명 폴더를 미리 만들어 두었다면 폴더 ID를 적으세요.
   비워 두면 이름이 FOLDER_NAME 인 폴더를 찾거나 없으면 자동으로 만듭니다. */
var FOLDER_ID = '';

var CODE_VERSION = '2.0.0';
var TIMEZONE = 'Asia/Seoul';
var PHOTO_MAX_BYTES = 10 * 1024 * 1024;      /* 10MB */
var SIGNATURE_MAX_BYTES = 2 * 1024 * 1024;   /* 2MB */
var LOCK_WAIT_MS = 30000;

/* ── 학생기록 시트 (v1.0 그대로 · 24열 A~X) ───────────────────────────────── */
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

/* ── 동의서 4종 시트 설정 ─────────────────────────────────────────────────── */
var CONSENT_ORDER = ['health', 'safety', 'nonAgency', 'liability'];

function safetyRuleHeaders_() {
  var out = [];
  for (var i = 1; i <= 10; i++) out.push('수칙' + i + '동의');
  return out;
}

function consentConfig_() {
  return {
    health: {
      sheetName: '건강진술서',
      label: '건강 진술서',
      signKind: '건강진술',
      headers: ['접수번호', '제출일시', '한글성명', '생년월일', '미성년자여부', 'YES개수', 'YES항목', '서명URL', '보호자성명', '보호자서명URL', '서명일', '전체답변(JSON)'],
      widths: {
        '접수번호': 140, '제출일시': 165, '한글성명': 100, '생년월일': 105, '미성년자여부': 95,
        'YES개수': 80, 'YES항목': 130, '서명URL': 230, '보호자성명': 110, '보호자서명URL': 230,
        '서명일': 105, '전체답변(JSON)': 420
      }
    },
    safety: {
      sheetName: '안전수칙동의서',
      label: '표준 안전 다이빙 수칙 이해 진술서',
      signKind: '안전수칙',
      headers: ['접수번호', '제출일시', '한글성명', '생년월일', '미성년자여부'].concat(safetyRuleHeaders_()).concat(['서명URL', '보호자성명', '보호자서명URL', '서명일']),
      widths: {
        '접수번호': 140, '제출일시': 165, '한글성명': 100, '생년월일': 105, '미성년자여부': 95,
        '서명URL': 230, '보호자성명': 110, '보호자서명URL': 230, '서명일': 105
      }
    },
    nonAgency: {
      sheetName: '비에이전시고지',
      label: '비-에이전시 고지 및 인정 동의서',
      signKind: '비에이전시',
      headers: ['접수번호', '제출일시', '한글성명', '영문성명', '이메일', '생년월일', '미성년자여부', '전체동의', '서명URL', '보호자성명', '보호자서명URL', '서명일'],
      widths: {
        '접수번호': 140, '제출일시': 165, '한글성명': 100, '영문성명': 150, '이메일': 210,
        '생년월일': 105, '미성년자여부': 95, '전체동의': 130, '서명URL': 230, '보호자성명': 110,
        '보호자서명URL': 230, '서명일': 105
      }
    },
    liability: {
      sheetName: '책임면제동의서',
      label: '책임 면제와 위험 가정 동의서',
      signKind: '책임면제',
      headers: ['접수번호', '제출일시', '한글성명', '생년월일', '미성년자여부', '추가활동', '전체동의', '서명URL', '보호자성명', '보호자서명URL', '서명일'],
      widths: {
        '접수번호': 140, '제출일시': 165, '한글성명': 100, '생년월일': 105, '미성년자여부': 95,
        '추가활동': 180, '전체동의': 130, '서명URL': 230, '보호자성명': 110, '보호자서명URL': 230,
        '서명일': 105
      }
    }
  };
}

/* ── GET: 상태 확인 ───────────────────────────────────────────────────────── */
function doGet() {
  return jsonOutput_({
    ok: true,
    service: 'SCUBAHOLIC PADI Student Record',
    version: CODE_VERSION,
    features: ['student-record', 'consents-v2'],
    time: nowSeoul_()
  });
}

/* ── POST: 학생 기록 1건 + 동의서 4종 저장 ────────────────────────────────── */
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

    var consentInvalid = validateConsents_(data);
    if (consentInvalid) return jsonOutput_({ ok: false, error: consentInvalid });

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

    /* 기존 "학생기록" 24열(A~X) 행 — v1.0 과 100% 동일하게 유지 */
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

    /* 동의서 4종 저장 (같은 접수번호 사용) */
    var consentReport = null;
    if (data.consents && typeof data.consents === 'object') {
      consentReport = saveConsents_(ss, data, id, timestamp, now);
    }

    return jsonOutput_({
      ok: true,
      id: id,
      timestamp: timestamp,
      photoSaved: photoUrl ? true : false,
      version: CODE_VERSION,
      consents: consentReport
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

/* ── 검증: 학생기록 (v1.0 과 동일) ────────────────────────────────────────── */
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
  if (data.consents !== undefined && data.consents !== null && typeof data.consents !== 'object') {
    return '동의서 데이터 형식이 올바르지 않습니다.';
  }
  return '';
}

/* ── 검증: 동의서 4종 ─────────────────────────────────────────────────────── */
function validateConsents_(data) {
  var hasConsents = data.consents !== undefined && data.consents !== null;
  if (!hasConsents) {
    /* v2 앱은 항상 동의서를 함께 보냅니다. (구버전 v1 앱 요청은 그대로 허용) */
    if (data.meta && String(data.meta.appVersion || '').indexOf('2.') === 0) {
      return '동의서 데이터가 비어 있습니다.';
    }
    return '';
  }
  if (typeof data.consents !== 'object') return '동의서 데이터 형식이 올바르지 않습니다.';

  var cfg = consentConfig_();
  for (var i = 0; i < CONSENT_ORDER.length; i++) {
    var key = CONSENT_ORDER[i];
    var c = data.consents[key];
    var label = cfg[key].label;
    if (!c || typeof c !== 'object') return label + ' 데이터가 없습니다.';
    if (!isSignatureDataUrl_(c.signaturePng)) return label + ' 참가자 서명이 없습니다.';
    if (!validDateStr_(c.signDate)) return label + ' 서명 날짜가 올바르지 않습니다.';
    if (c.minor === true) {
      if (!text_(c.guardianName)) return label + ' 보호자 성명이 비어 있습니다.';
      if (!isSignatureDataUrl_(c.guardianSignaturePng)) return label + ' 보호자 서명이 없습니다.';
    }

    if (key === 'health') {
      if (!isTrue_(c.introAgreed) || !isTrue_(c.guideAgreed) || !isTrue_(c.declarationAgreed)) {
        return '건강 진술서 필수 동의 항목이 확인되지 않았습니다.';
      }
      var answers = c.answers;
      if (!answers || typeof answers.length !== 'number' || answers.length !== 34) {
        return '건강 내력 질의서 34개 항목 응답이 올바르지 않습니다.';
      }
      for (var a = 0; a < answers.length; a++) {
        var av = answers[a] && answers[a].a;
        if (av !== 'YES' && av !== 'NO') return '건강 내력 질의서 ' + (a + 1) + '번 항목 응답이 비어 있습니다.';
      }
    } else if (key === 'safety') {
      if (!isTrue_(c.introAgreed) || !isTrue_(c.finalAgreed)) {
        return '안전 수칙 이해 진술서 필수 동의 항목이 확인되지 않았습니다.';
      }
      if (!isAllTrueArray_(c.rules, 10)) return '안전 수칙 10개 동의가 모두 확인되지 않았습니다.';
    } else if (key === 'nonAgency') {
      if (!isAllTrueArray_(c.items, 12)) return '비-에이전시 고지 및 책임 면제 12개 항목 동의가 모두 확인되지 않았습니다.';
    } else if (key === 'liability') {
      if (!isAllTrueArray_(c.items, 8)) return '책임 면제와 위험 가정 8개 항목 동의가 모두 확인되지 않았습니다.';
    }
  }
  return '';
}

function isTrue_(v) { return v === true; }

function isAllTrueArray_(arr, len) {
  if (!arr || typeof arr.length !== 'number' || arr.length !== len) return false;
  for (var i = 0; i < len; i++) if (arr[i] !== true) return false;
  return true;
}

function validDateStr_(v) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim());
}

function isSignatureDataUrl_(v) {
  if (typeof v !== 'string') return false;
  if (!/^data:image\/(png|jpeg);base64,/.test(v)) return false;
  var approxBytes = Math.floor(v.replace(/\s/g, '').length * 3 / 4);
  return approxBytes > 100 && approxBytes <= SIGNATURE_MAX_BYTES;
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

function applyHeaderStyle_(sheet, headers, widths) {
  var headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setValues([headers]);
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

  for (var c = 0; c < headers.length; c++) {
    var w = (widths && widths[headers[c]]) || 130;
    sheet.setColumnWidth(c + 1, w);
  }

  try {
    sheet.getRange(2, 1, sheet.getMaxRows() - 1, headers.length)
      .setVerticalAlignment('middle')
      .setWrap(true);
    sheet.getRange(2, 1, sheet.getMaxRows() - 1, 1).setNumberFormat('@');
  } catch (ignore) {}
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
    applyHeaderStyle_(sheet, HEADERS, COLUMN_WIDTHS);
  }

  return sheet;
}

function ensureConsentSheet_(ss, cfg) {
  var sheet = ss.getSheetByName(cfg.sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(cfg.sheetName);
  }

  var needsHeader = false;
  if (sheet.getLastRow() === 0) {
    needsHeader = true;
  } else if (String(sheet.getRange(1, 1).getValue()).trim() === '') {
    needsHeader = true;
  }

  if (needsHeader) {
    applyHeaderStyle_(sheet, cfg.headers, cfg.widths);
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

/* ── 전자서명 PNG 저장 ────────────────────────────────────────────────────── */
function saveSignature_(folder, ymd, nameKo, kindLabel, signKind, dataUrl) {
  var b64 = String(dataUrl).replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
  if (!b64) throw new Error('서명 데이터가 비어 있습니다.');
  var bytes = Utilities.base64Decode(b64);
  if (bytes.length > SIGNATURE_MAX_BYTES) throw new Error('서명 이미지가 너무 큽니다.');

  var safeName = sanitizePart_(nameKo) || '학생';
  /* 파일명: YYYYMMDD_이름_서명_종류.png / YYYYMMDD_이름_보호자서명_종류.png */
  var base = [ymd, safeName, kindLabel, signKind].join('_');
  var fileName = base + '.png';
  var n = 1;
  while (folder.getFilesByName(fileName).hasNext()) {
    n++;
    fileName = base + '_' + n + '.png';
  }

  var blob = Utilities.newBlob(bytes, 'image/png', fileName);
  var file = folder.createFile(blob);

  /* 소유자 전용(비공개)으로 고정 */
  try { file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (ignore) {}
  try { folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (ignore) {}
  try { file.setDescription('스쿠버홀릭 제주 PADI 동의서 전자서명 · ' + signKind + ' · ' + text_(nameKo)); } catch (ignore) {}

  return file.getUrl();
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

/* ── 동의서 4종 저장 ──────────────────────────────────────────────────────── */
function saveConsents_(ss, data, id, timestamp, now) {
  var report = { saved: [], failed: [] };
  for (var i = 0; i < CONSENT_ORDER.length; i++) {
    var key = CONSENT_ORDER[i];
    try {
      saveConsentDoc_(ss, key, data.consents[key], data, id, timestamp, now);
      report.saved.push(key);
    } catch (err) {
      report.failed.push({
        key: key,
        error: err && err.message ? String(err.message) : String(err)
      });
    }
  }
  return report;
}

function saveConsentDoc_(ss, key, c, data, id, timestamp, now) {
  var cfg = consentConfig_()[key];
  var sheet = ensureConsentSheet_(ss, cfg);
  var folder = getPhotoFolder_();

  var nameKo = text_(data.nameKo);
  var birthDate = text_(data.birthDate);
  var minorTxt = c.minor === true ? '미성년자' : '성인';
  var signDate = text_(c.signDate);
  var gName = c.minor === true ? text_(c.guardianName) : '';
  var ymd = Utilities.formatDate(now, TIMEZONE, 'yyyyMMdd');

  var sigUrl = saveSignature_(folder, ymd, nameKo, '서명', cfg.signKind, c.signaturePng);
  var gSigUrl = '';
  if (c.minor === true && c.guardianSignaturePng) {
    gSigUrl = saveSignature_(folder, ymd, nameKo, '보호자서명', cfg.signKind, c.guardianSignaturePng);
  }

  var row;
  if (key === 'health') {
    var answers = c.answers || [];
    var yesItems = [];
    var cleanAnswers = [];
    for (var a = 0; a < answers.length; a++) {
      var ans = answers[a] || {};
      var no = Number(ans.no) || (a + 1);
      var val = String(ans.a || '');
      if (val === 'YES') yesItems.push(no);
      cleanAnswers.push({ no: no, q: text_(ans.q), a: val });
    }
    row = [
      id, timestamp, nameKo, birthDate, minorTxt,
      yesItems.length, yesItems.join(', '),
      sigUrl, gName, gSigUrl, signDate,
      JSON.stringify(cleanAnswers)
    ];
  } else if (key === 'safety') {
    var rules = c.rules || [];
    row = [id, timestamp, nameKo, birthDate, minorTxt];
    for (var r = 0; r < 10; r++) row.push(rules[r] === true ? '동의' : '미동의');
    row.push(sigUrl, gName, gSigUrl, signDate);
  } else if (key === 'nonAgency') {
    var naItems = c.items || [];
    var naAgreed = countTrue_(naItems);
    row = [
      id, timestamp, nameKo, text_(data.nameEn), text_(data.email), birthDate, minorTxt,
      '동의 (' + naAgreed + '/' + naItems.length + ')',
      sigUrl, gName, gSigUrl, signDate
    ];
  } else if (key === 'liability') {
    var lbItems = c.items || [];
    var lbAgreed = countTrue_(lbItems);
    row = [
      id, timestamp, nameKo, birthDate, minorTxt,
      text_(c.extraActivity),
      '동의 (' + lbAgreed + '/' + lbItems.length + ')',
      sigUrl, gName, gSigUrl, signDate
    ];
  }

  sheet.appendRow(row);
}

function countTrue_(arr) {
  var n = 0;
  if (!arr) return 0;
  for (var i = 0; i < arr.length; i++) if (arr[i] === true) n++;
  return n;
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
