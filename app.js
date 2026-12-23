/* ═══════════════════════════════════════════════════════════════
   스쿠버홀릭 제주 · PADI 학생기록파일 + 필수 동의서 4종 (v2.0)
   - 5단계 위저드: ① 학생기록 → ② 건강진술 → ③ 안전수칙 → ④ 비-에이전시 → ⑤ 책임면제
   - 시트 전송: config.js 의 window.APP_CONFIG.APPS_SCRIPT_URL (비어 있으면 데모 모드)
   - 제출된 개인정보는 localStorage/sessionStorage 등에 저장하지 않습니다.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ───────────── Config ───────────── */
  var CONFIG = (window.APP_CONFIG && typeof window.APP_CONFIG === 'object') ? window.APP_CONFIG : {};
  var APPS_SCRIPT_URL = typeof CONFIG.APPS_SCRIPT_URL === 'string' ? CONFIG.APPS_SCRIPT_URL.trim() : '';
  var IS_LIVE = /^https:\/\/script\.google\.com\//.test(APPS_SCRIPT_URL);
  var CONSENTS = (window.PADI_CONSENTS && typeof window.PADI_CONSENTS === 'object') ? window.PADI_CONSENTS : null;

  /* ───────────── Constants ───────────── */
  var MAX_ORIGINAL_BYTES = 10 * 1024 * 1024;   /* 10MB */
  var RESIZE_MAX_SIDE = 1200;
  var RESIZE_QUALITY = 0.85;
  var REQUEST_TIMEOUT_MS = 30000;
  var APP_VERSION = '2.0.0';
  var TOTAL_STEPS = 5;

  var STEP_LABELS = ['학생기록', '건강진술', '안전수칙', '비-에이전시', '책임면제'];
  var STEP_LONG = [
    '학생기록',
    '건강 진술서',
    '표준 안전 다이빙 수칙 이해 진술서',
    '비-에이전시 고지 및 인정 동의서',
    '책임 면제와 위험 가정 동의서'
  ];
  var HEALTH_Q_COUNT = 34;
  var SAFETY_RULE_COUNT = 10;
  var NON_AGENCY_ITEM_COUNT = 12;
  var LIABILITY_ITEM_COUNT = 8;

  var FIELD_ORDER = [
    'nameKo', 'nameEn', 'email', 'birthDate', 'address', 'phone',
    'maritalStatus', 'gender', 'job', 'referrer',
    'emergencyName', 'relation', 'emergencyPhone', 'emergencyAddress',
    'heightCm', 'weightKg', 'shoeMm', 'photo', 'consent'
  ];

  var SIMPLE_INPUTS = [
    'nameKo', 'nameEn', 'email', 'birthDate', 'address', 'phone',
    'job', 'referrer', 'emergencyName', 'relation', 'emergencyPhone', 'emergencyAddress',
    'heightCm', 'weightKg', 'shoeMm'
  ];

  /* 전자서명 캔버스 내부 해상도 (CSS 비율 10:3) */
  var PAD_W = 1000;
  var PAD_H = 300;

  /* ───────────── Helpers ───────────── */
  function $(id) { return document.getElementById(id); }

  function h(tag, props) {
    var node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'dataset') { Object.keys(v).forEach(function (d) { node.dataset[d] = v[d]; }); }
        else if (k.indexOf('on') === 0 && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else if (v === true) node.setAttribute(k, '');
        else node.setAttribute(k, v);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === undefined || c === null || c === false) continue;
      if (Array.isArray(c)) {
        c.forEach(function (x) { if (x !== undefined && x !== null && x !== false) node.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
      } else {
        node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      }
    }
    return node;
  }

  function digits(v) { return String(v || '').replace(/\D/g, ''); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function seoulParts(date) {
    try {
      var parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      }).formatToParts(date);
      var out = {};
      parts.forEach(function (p) { if (p.type !== 'literal') out[p.type] = p.value; });
      if (out.hour === '24') out.hour = '00';
      return out;
    } catch (e) {
      return {
        year: String(date.getFullYear()), month: pad2(date.getMonth() + 1), day: pad2(date.getDate()),
        hour: pad2(date.getHours()), minute: pad2(date.getMinutes()), second: pad2(date.getSeconds())
      };
    }
  }

  function todaySeoul() {
    var p = seoulParts(new Date());
    return p.year + '-' + p.month + '-' + p.day;
  }

  function formatDateTimeSeoul(date) {
    var p = seoulParts(date);
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute + ':' + p.second;
  }

  function formatBytes(bytes) {
    if (!isFinite(bytes) || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function randomCode(len) {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var out = '';
    try {
      var arr = new Uint32Array(len);
      if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(arr);
        for (var i = 0; i < len; i++) out += chars[arr[i] % chars.length];
        return out;
      }
    } catch (e) { /* fall through */ }
    for (var j = 0; j < len; j++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  /* 만 나이 (오늘, 서울 기준) */
  function calcAge(birthDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(birthDate || ''))) return -1;
    var b = birthDate.split('-').map(Number);
    var t = todaySeoul().split('-').map(Number);
    var age = t[0] - b[0];
    if (t[1] < b[1] || (t[1] === b[1] && t[2] < b[2])) age--;
    return age;
  }

  function isMinorBirth(birthDate) {
    var age = calcAge(birthDate);
    return age >= 0 && age < 18;
  }

  function validSignDate(v) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return false;
    var d = new Date(v + 'T00:00:00');
    if (isNaN(d.getTime())) return false;
    if (v > todaySeoul()) return false;
    if (v < '1900-01-01') return false;
    return true;
  }

  function maskName(v) {
    v = String(v || '').trim();
    if (!v) return '-';
    if (v.length === 1) return '*';
    if (v.length === 2) return v[0] + '*';
    return v[0] + '*'.repeat(Math.min(v.length - 2, 3)) + v[v.length - 1];
  }

  /* ───────────── Phone formatting ───────────── */
  function formatPhone(raw) {
    var d = digits(raw).slice(0, 11);
    if (!d) return '';
    if (d.indexOf('02') === 0) {
      if (d.length <= 2) return d;
      if (d.length <= 5) return d.slice(0, 2) + '-' + d.slice(2);
      if (d.length <= 9) return d.slice(0, 2) + '-' + d.slice(2, d.length - 4) + '-' + d.slice(-4);
      return d.slice(0, 2) + '-' + d.slice(2, 6) + '-' + d.slice(6, 10);
    }
    if (/^1[5-8]/.test(d)) {
      if (d.length <= 4) return d;
      return d.slice(0, 4) + '-' + d.slice(4, 8);
    }
    if (d.length <= 3) return d;
    if (d.length <= 7) return d.slice(0, 3) + '-' + d.slice(3);
    if (d.length <= 10 && d.indexOf('010') !== 0) {
      return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    }
    if (d.length <= 10) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7, 11);
  }

  function validPhoneDigits(d) {
    if (d.length < 9 || d.length > 11) return false;
    if (/^1[5-8]/.test(d)) return d.length === 8;
    return true;
  }

  /* ───────────── Elements ───────────── */
  var els = {
    app: $('app'),
    form: $('recordForm'),
    demoBanner: $('demoBanner'),
    errorSummary: $('errorSummary'),
    errorSummaryTitle: $('errorSummaryTitle'),
    errorSummaryList: $('errorSummaryList'),
    submitBtn: $('submitBtn'),
    submitLabel: $('submitLabel'),
    submitError: $('submitError'),
    submitErrorText: $('submitErrorText'),
    prevBtn: $('prevBtn'),
    nextBtn: $('nextBtn'),
    stepStatus: $('stepStatus'),
    consent: $('consent'),
    address: $('address'),
    emergencyAddress: $('emergencyAddress'),
    sameAsAddress: $('sameAsAddress'),
    birthDate: $('birthDate'),
    minorHint: $('minorHint'),
    nameKo: $('nameKo'),
    email: $('email'),
    photo: $('photo'),
    photoDrop: $('photoDrop'),
    photoPreview: $('photoPreview'),
    photoImg: $('photoImg'),
    photoName: $('photoName'),
    photoInfo: $('photoInfo'),
    photoRemove: $('photoRemove'),
    resultView: $('resultView'),
    resultIcon: $('resultIcon'),
    resultMode: $('resultMode'),
    resultTitle: $('resultTitle'),
    resultSub: $('resultSub'),
    resultId: $('resultId'),
    resultTime: $('resultTime'),
    resultNotice: $('resultNotice'),
    resultHealthBanner: $('resultHealthBanner'),
    resultHealthTitle: $('resultHealthTitle'),
    resultHealthText: $('resultHealthText'),
    resultPartial: $('resultPartial'),
    checklistBadge: $('checklistBadge'),
    docChecklist: $('docChecklist'),
    summaryList: $('summaryList'),
    newRecordBtn: $('newRecordBtn'),
    printBtn: $('printBtn'),
    downloadJsonBtn: $('downloadJsonBtn'),
    printSheet: $('printSheet'),
    psId: $('psId'),
    psTime: $('psTime'),
    psMode: $('psMode'),
    psTable: $('psTable'),
    psConsent: $('psConsent'),
    psPhotoImg: $('psPhotoImg'),
    psPhotoNone: $('psPhotoNone'),
    psDocs: $('psDocs')
  };

  /* ───────────── State (메모리 전용 · 저장소 사용 안 함) ───────────── */
  var state = {
    photo: null,
    result: null,
    submitting: false,
    step: 1,
    maxStepReached: 1,
    completed: { 1: false, 2: false, 3: false, 4: false, 5: false },
    minor: false,
    guardianName: '',
    pads: {},
    built: { 2: false, 3: false, 4: false, 5: false }
  };

  /* ═══════════════════════════════════════════════════════════════
     STEP 1 · 학생기록 (기존 v1.0 검증 로직 그대로)
     ═══════════════════════════════════════════════════════════════ */
  var validators = {
    nameKo: function (v) {
      v = v.trim();
      if (!v) return '성명(한글)을 입력해 주세요.';
      if (v.length < 2) return '성명을 정확히 입력해 주세요.';
      if (!/^[가-힣A-Za-z\s·.-]+$/.test(v)) return '성명(한글)은 한글 또는 영문으로 입력해 주세요.';
      return '';
    },
    nameEn: function (v) {
      v = v.trim();
      if (!v) return '영문 성명을 입력해 주세요.';
      if (!/^[A-Za-z][A-Za-z .'-]*$/.test(v)) return '영문 성명은 영문으로 입력해 주세요. (예: Hong Gil Dong)';
      return '';
    },
    email: function (v) {
      v = v.trim();
      if (!v) return '이메일을 입력해 주세요.';
      if (!/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(v)) return '이메일 형식을 확인해 주세요. (예: name@example.com)';
      return '';
    },
    birthDate: function (v) {
      if (!v) return '생년월일을 선택해 주세요.';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return '생년월일 형식이 올바르지 않습니다.';
      var d = new Date(v + 'T00:00:00');
      if (isNaN(d.getTime())) return '생년월일을 다시 확인해 주세요.';
      if (v > todaySeoul()) return '생년월일은 오늘 이후일 수 없습니다.';
      if (v < '1900-01-01') return '생년월일을 다시 확인해 주세요.';
      return '';
    },
    address: function (v) {
      v = v.trim();
      if (!v) return '주소를 입력해 주세요.';
      if (v.length < 5) return '주소를 정확히 입력해 주세요.';
      return '';
    },
    phone: function (v) {
      var d = digits(v);
      if (!d) return '연락처를 입력해 주세요.';
      if (!validPhoneDigits(d)) return '연락처를 정확히 입력해 주세요. (예: 010-1234-5678)';
      return '';
    },
    maritalStatus: function () {
      return document.querySelector('input[name="maritalStatus"]:checked') ? '' : '결혼여부를 선택해 주세요.';
    },
    gender: function () {
      return document.querySelector('input[name="gender"]:checked') ? '' : '성별을 선택해 주세요.';
    },
    job: function (v) {
      if (!v.trim()) return '직업을 입력해 주세요.';
      return '';
    },
    referrer: function (v) {
      if (!v.trim()) return '소개한 사람을 입력해 주세요. (예: 지인 이름, 네이버 검색, 인스타그램 등)';
      return '';
    },
    emergencyName: function (v) {
      if (!v.trim()) return '비상연락인 성명을 입력해 주세요.';
      return '';
    },
    relation: function (v) {
      if (!v.trim()) return '비상연락인과의 관계를 입력해 주세요.';
      return '';
    },
    emergencyPhone: function (v) {
      var d = digits(v);
      if (!d) return '비상 연락처를 입력해 주세요.';
      if (!validPhoneDigits(d)) return '비상 연락처를 정확히 입력해 주세요. (예: 010-1234-5678)';
      return '';
    },
    emergencyAddress: function (v) {
      if (els.sameAsAddress.checked) return '';
      if (!v.trim()) return '비상 연락처 주소를 입력해 주세요.';
      if (v.trim().length < 5) return '비상 연락처 주소를 정확히 입력해 주세요.';
      return '';
    },
    heightCm: function (v) {
      if (String(v).trim() === '') return '신장을 입력해 주세요.';
      var n = Number(v);
      if (!isFinite(n) || n < 100 || n > 250) return '신장을 100~250 사이 숫자로 입력해 주세요. (cm)';
      return '';
    },
    weightKg: function (v) {
      if (String(v).trim() === '') return '체중을 입력해 주세요.';
      var n = Number(v);
      if (!isFinite(n) || n < 20 || n > 300) return '체중을 20~300 사이 숫자로 입력해 주세요. (kg)';
      return '';
    },
    shoeMm: function (v) {
      if (String(v).trim() === '') return '신발사이즈를 입력해 주세요.';
      var n = Number(v);
      if (!isFinite(n) || n < 100 || n > 350) return '신발사이즈를 100~350 사이 숫자로 입력해 주세요. (mm)';
      return '';
    },
    photo: function () {
      return state.photo ? '' : '증명사진을 첨부해 주세요.';
    },
    consent: function () {
      return els.consent.checked ? '' : '개인정보 수집·이용에 동의해 주세요.';
    }
  };

  function getValue(key) {
    var input = $(key);
    if (input && typeof input.value === 'string') return input.value;
    return '';
  }

  function validateOne(key) {
    return validators[key](getValue(key));
  }

  var activeErrors = {};

  function setFieldAria(key, invalid) {
    if (key === 'maritalStatus' || key === 'gender') {
      var group = document.querySelector('input[name="' + key + '"]');
      if (group) {
        var fs = group.closest('fieldset');
        if (fs) fs.classList.toggle('is-invalid', invalid);
      }
      return;
    }
    var input = $(key);
    if (!input) return;
    if (invalid) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    if (key === 'consent') {
      var row = input.closest('.check-row');
      if (row) row.classList.toggle('is-invalid', invalid);
    }
  }

  function renderErrorSummary() {
    var keys = FIELD_ORDER.filter(function (k) { return !!activeErrors[k]; });
    if (!keys.length) {
      els.errorSummary.hidden = true;
      els.errorSummaryList.textContent = '';
      return;
    }
    els.errorSummaryTitle.textContent = '확인이 필요한 항목이 ' + keys.length + '개 있습니다.';
    els.errorSummaryList.textContent = '';
    keys.forEach(function (k) {
      var li = document.createElement('li');
      li.textContent = activeErrors[k];
      els.errorSummaryList.appendChild(li);
    });
    els.errorSummary.hidden = false;
  }

  function showFieldError(key, message) {
    var errEl = $('err-' + key);
    if (errEl) {
      errEl.textContent = message;
      errEl.hidden = false;
    }
    setFieldAria(key, true);
    activeErrors[key] = message;
    renderErrorSummary();
  }

  function clearFieldError(key) {
    var errEl = $('err-' + key);
    if (errEl) {
      errEl.textContent = '';
      errEl.hidden = true;
    }
    setFieldAria(key, false);
    if (activeErrors[key]) {
      delete activeErrors[key];
      renderErrorSummary();
    }
  }

  function clearAllErrors() {
    activeErrors = {};
    FIELD_ORDER.forEach(function (k) {
      var errEl = $('err-' + k);
      if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
      setFieldAria(k, false);
    });
    els.errorSummary.hidden = true;
    els.errorSummaryList.textContent = '';
  }

  function showErrorSummary(errors) {
    activeErrors = {};
    FIELD_ORDER.forEach(function (k) {
      if (errors[k]) activeErrors[k] = errors[k];
    });
    renderErrorSummary();
  }

  function validateAll() {
    var errors = {};
    FIELD_ORDER.forEach(function (key) {
      var msg = '';
      try { msg = validateOne(key); } catch (e) { msg = ''; }
      if (msg) errors[key] = msg;
    });
    return errors;
  }

  function focusField(key) {
    var target = null;
    if (key === 'maritalStatus' || key === 'gender') target = document.querySelector('input[name="' + key + '"]');
    else if (key === 'photo') target = els.photo;
    else target = $(key);
    if (!target) return;
    if (key === 'photo') {
      var pick = document.querySelector('.photo-pick');
      if (pick) { pick.scrollIntoView({ block: 'center', behavior: 'auto' }); return; }
    }
    try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    var wrap = target.closest('.field, .field-group, .consent-card') || target;
    wrap.scrollIntoView({ block: 'center', behavior: 'auto' });
  }

  /* ───────────── Address sync ───────────── */
  function syncEmergencyAddress() {
    if (els.sameAsAddress.checked) {
      els.emergencyAddress.value = els.address.value;
      els.emergencyAddress.readOnly = true;
      clearFieldError('emergencyAddress');
    } else {
      els.emergencyAddress.readOnly = false;
    }
  }

  /* ───────────── Photo ───────────── */
  function showPhotoError(message) { showFieldError('photo', message); }
  function clearPhotoError() { clearFieldError('photo'); }

  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image decode failed')); };
      img.src = url;
    });
  }

  function resizeToJpeg(img) {
    var sw = img.naturalWidth || img.width;
    var sh = img.naturalHeight || img.height;
    if (!sw || !sh) throw new Error('invalid image size');
    var scale = Math.min(1, RESIZE_MAX_SIDE / Math.max(sw, sh));
    var w = Math.max(1, Math.round(sw * scale));
    var hh = Math.max(1, Math.round(sh * scale));
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = hh;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, hh);
    ctx.drawImage(img, 0, 0, w, hh);
    var dataUrl = canvas.toDataURL('image/jpeg', RESIZE_QUALITY);
    var base64 = dataUrl.split(',')[1] || '';
    if (!base64) throw new Error('encode failed');
    return { dataUrl: dataUrl, base64: base64, width: w, height: hh, bytes: Math.round(base64.length * 3 / 4) };
  }

  function handlePhotoFile(file) {
    clearPhotoError();
    if (!file) return;
    var isImage = /^image\//i.test(file.type || '') || /\.(jpe?g|png|webp|heic|heif|bmp|gif)$/i.test(file.name || '');
    if (!isImage) {
      showPhotoError('이미지 파일만 첨부할 수 있습니다. (JPG · PNG · HEIC)');
      els.photo.value = '';
      return;
    }
    if (file.size > MAX_ORIGINAL_BYTES) {
      showPhotoError('증명사진은 최대 10MB까지 첨부할 수 있습니다. (' + formatBytes(file.size) + ')');
      els.photo.value = '';
      return;
    }
    loadImageFromFile(file).then(function (img) {
      var res = resizeToJpeg(img);
      state.photo = {
        originalName: file.name || 'photo',
        originalType: file.type || 'image/jpeg',
        originalSize: file.size,
        dataUrl: res.dataUrl,
        base64: res.base64,
        width: res.width,
        height: res.height,
        bytes: res.bytes
      };
      renderPhotoPreview();
      clearPhotoError();
    }).catch(function () {
      state.photo = null;
      renderPhotoPreview();
      els.photo.value = '';
      showPhotoError('이 사진을 열 수 없습니다. JPG 또는 PNG 형식의 다른 사진으로 다시 시도해 주세요.');
    });
  }

  function renderPhotoPreview() {
    if (!state.photo) {
      els.photoDrop.hidden = false;
      els.photoPreview.hidden = true;
      els.photoImg.removeAttribute('src');
      return;
    }
    var p = state.photo;
    els.photoDrop.hidden = true;
    els.photoPreview.hidden = false;
    els.photoImg.src = p.dataUrl;
    els.photoName.textContent = p.originalName;
    var sizeNote = formatBytes(p.originalSize) + ' → ' + formatBytes(p.bytes) + '로 자동 압축';
    els.photoInfo.textContent = p.width + '×' + p.height + 'px · JPEG · ' + sizeNote;
    clearPhotoError();
  }

  function removePhoto() {
    state.photo = null;
    els.photo.value = '';
    renderPhotoPreview();
    clearPhotoError();
  }

  /* ═══════════════════════════════════════════════════════════════
     전자서명 패드 (Signature Pad)
     ═══════════════════════════════════════════════════════════════ */
  function createPad(canvas) {
    var ctx = canvas.getContext('2d');
    canvas.width = PAD_W;
    canvas.height = PAD_H;

    var pad = {
      canvas: canvas,
      ctx: ctx,
      hasInk: false,
      drawing: false,
      last: null,
      dataUrl: '',
      onChange: null
    };

    function baseStyle() {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#10263a';
      ctx.fillStyle = '#10263a';
      ctx.lineWidth = 6;
    }

    function pos(e) {
      var r = canvas.getBoundingClientRect();
      var w = r.width || 1;
      var hh = r.height || 1;
      return {
        x: (e.clientX - r.left) * PAD_W / w,
        y: (e.clientY - r.top) * PAD_H / hh
      };
    }

    function notify() {
      if (typeof pad.onChange === 'function') pad.onChange(pad);
    }

    function markInk() {
      if (!pad.hasInk) {
        pad.hasInk = true;
        canvas.classList.add('has-ink');
      }
    }

    function commit() {
      pad.dataUrl = pad.hasInk ? canvas.toDataURL('image/png') : '';
      notify();
    }

    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      pad.drawing = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (ignore) {}
      baseStyle();
      var p = pos(e);
      pad.last = p;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
      ctx.fill();
      markInk();
      commit();
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!pad.drawing) return;
      e.preventDefault();
      var p = pos(e);
      if (pad.last) {
        ctx.beginPath();
        ctx.moveTo(pad.last.x, pad.last.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      pad.last = p;
    });

    function endStroke(e) {
      if (!pad.drawing) return;
      pad.drawing = false;
      try { if (e && e.pointerId !== undefined) canvas.releasePointerCapture(e.pointerId); } catch (ignore) {}
      pad.last = null;
      commit();
    }

    canvas.addEventListener('pointerup', endStroke);
    canvas.addEventListener('pointercancel', endStroke);

    pad.clear = function () {
      ctx.clearRect(0, 0, PAD_W, PAD_H);
      pad.hasInk = false;
      pad.dataUrl = '';
      pad.drawing = false;
      pad.last = null;
      canvas.classList.remove('has-ink');
      notify();
    };

    pad.load = function (url, cb) {
      var img = new Image();
      img.onload = function () {
        ctx.clearRect(0, 0, PAD_W, PAD_H);
        var s = Math.min(PAD_W / img.width, PAD_H / img.height, 1);
        var w = img.width * s;
        var hh = img.height * s;
        ctx.drawImage(img, (PAD_W - w) / 2, (PAD_H - hh) / 2, w, hh);
        pad.hasInk = true;
        pad.dataUrl = canvas.toDataURL('image/png');
        canvas.classList.add('has-ink');
        notify();
        if (cb) cb(null);
      };
      img.onerror = function () { if (cb) cb(new Error('signature load failed')); };
      img.src = url;
    };

    pad.toDataURL = function () {
      if (!pad.hasInk) return '';
      return pad.dataUrl || canvas.toDataURL('image/png');
    };

    return pad;
  }

  function makeSignCard(opts) {
    /* opts: { padKey, title, reuseFrom, reuseLabel, required } */
    var canvas = h('canvas', { class: 'sign-canvas', 'aria-label': opts.title + ' 서명란' });
    var placeholder = h('span', { class: 'sign-placeholder', text: '여기에 손가락으로 서명해 주세요' });
    var stateEl = h('span', { class: 'pad-state', text: '아직 서명 전' });
    var errEl = h('p', { class: 'field-error js-err', role: 'alert', hidden: true });

    var actions = [];
    if (opts.reuseFrom) {
      actions.push(h('button', {
        type: 'button',
        class: 'btn-mini btn-reuse',
        dataset: { reuseFrom: opts.reuseFrom },
        text: opts.reuseLabel || '2단계 서명 그대로 불러오기'
      }));
    }
    actions.push(h('button', { type: 'button', class: 'btn-mini', dataset: { signClear: opts.padKey }, text: '다시 지우기' }));

    var card = h('div', { class: 'sign-card', dataset: { pad: opts.padKey } },
      h('div', { class: 'sign-head' },
        h('span', { class: 'sign-title' }, opts.title, opts.required === false ? null : h('em', { text: ' *' })),
        h('div', { class: 'sign-actions' }, actions)
      ),
      h('div', { class: 'sign-pad-wrap' }, canvas, placeholder),
      h('div', { class: 'sign-foot' }, stateEl),
      errEl
    );

    var pad = createPad(canvas);
    pad.onChange = function () {
      placeholder.hidden = pad.hasInk;
      stateEl.textContent = pad.hasInk ? '서명됨' : '아직 서명 전';
      stateEl.classList.toggle('is-signed', pad.hasInk);
      if (pad.hasInk) {
        errEl.hidden = true;
        errEl.textContent = '';
        card.classList.remove('has-error');
      }
      refreshReuseButtons();
    };
    state.pads[opts.padKey] = pad;

    card.querySelector('[data-sign-clear]').addEventListener('click', function () {
      pad.clear();
    });

    return card;
  }

  function refreshReuseButtons() {
    var btns = document.querySelectorAll('button[data-reuse-from]');
    Array.prototype.forEach.call(btns, function (btn) {
      var src = state.pads[btn.getAttribute('data-reuse-from')];
      var ok = !!(src && src.hasInk);
      btn.disabled = !ok;
      btn.title = ok ? '2단계에서 서명한 그대로 불러옵니다.' : '2단계에서 먼저 서명해 주세요.';
    });
  }

  function setPadError(padKey, msg) {
    var card = document.querySelector('.sign-card[data-pad="' + padKey + '"]');
    if (!card) return;
    var errEl = card.querySelector('.js-err');
    if (msg) {
      if (errEl) { errEl.textContent = msg; errEl.hidden = false; }
      card.classList.add('has-error');
    } else {
      if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
      card.classList.remove('has-error');
    }
  }

  /* ═══════════════════════════════════════════════════════════════
     동의서 4종 화면 생성
     ═══════════════════════════════════════════════════════════════ */
  function currentName() {
    var v = els.nameKo ? els.nameKo.value.trim() : '';
    return v;
  }

  function currentEmail() {
    return els.email ? els.email.value.trim() : '';
  }

  function syncIdentityFills() {
    var name = currentName();
    var email = currentEmail();
    Array.prototype.forEach.call(document.querySelectorAll('.fill-name'), function (el) {
      el.textContent = name || '(1단계 성명)';
      el.classList.toggle('is-empty', !name);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.fill-email'), function (el) {
      el.textContent = email || '(1단계 이메일)';
      el.classList.toggle('is-empty', !email);
    });
    if (els.minorHint) {
      if (state.minor) {
        els.minorHint.textContent = '생년월일 기준 만 18세 미만(미성년자)입니다 — 2~5단계 동의서에 보호자 성명·서명이 필요합니다.';
        els.minorHint.hidden = false;
      } else {
        els.minorHint.hidden = true;
      }
    }
  }

  function tokenizeInto(parent, text) {
    var parts = String(text || '').split(/(\{name\}|\[\[ACTIVITY\]\])/);
    parts.forEach(function (part) {
      if (!part) return;
      if (part === '{name}') {
        parent.appendChild(h('span', { class: 'fill-name', text: currentName() || '(1단계 성명)' }));
      } else if (part === '[[ACTIVITY]]') {
        parent.appendChild(h('input', {
          type: 'text',
          class: 'inline-activity liab-activity',
          id: 'liabActivity',
          maxlength: '80',
          placeholder: '예: 수영, 카약 (없으면 비움)',
          'aria-label': '기타 포함 활동'
        }));
      } else {
        parent.appendChild(document.createTextNode(part));
      }
    });
  }

  function makeAgreeRow(id, text, opts) {
    opts = opts || {};
    var input = h('input', { type: 'checkbox', id: id });
    var textEl = h('span', { class: 'check-text' });
    if (text) tokenizeInto(textEl, text);
    else textEl.textContent = opts.label || '';
    var row = h('label', { class: 'check-row doc-agree', for: id }, input, h('span', { class: 'check-box', 'aria-hidden': 'true' }), textEl);
    row.addEventListener('change', function () {
      if (input.checked) row.classList.remove('is-invalid');
    });
    return row;
  }

  function makeGuardianBlock(docKey) {
    var input = h('input', {
      type: 'text',
      class: 'input guardian-name-input',
      id: 'guardian-' + docKey,
      maxlength: '30',
      placeholder: '보호자 성명',
      autocomplete: 'off',
      dataset: { guardianName: docKey }
    });
    var wrap = h('div', { class: 'guardian-block', dataset: { guardian: docKey }, hidden: true },
      h('div', { class: 'notice notice-guardian' },
        h('strong', { text: '미성년자(만 18세 미만) — 보호자 성명·서명이 필요합니다.' }),
        h('span', { text: '1단계 생년월일 기준으로 자동 표시되었습니다. 모든 동의서에 동일하게 적용됩니다.' })
      ),
      h('div', { class: 'field' },
        h('label', { class: 'field-label', for: 'guardian-' + docKey }, '보호자 성명', h('span', { class: 'req', text: '*' })),
        input
      ),
      makeSignCard({
        padKey: docKey + ':guardian',
        title: '보호자 서명',
        reuseFrom: docKey === 'health' ? null : 'health:guardian',
        reuseLabel: '2단계 보호자 서명 그대로 불러오기'
      })
    );
    input.addEventListener('input', function () {
      state.guardianName = input.value;
      syncGuardianNames(input);
    });
    return wrap;
  }

  function syncGuardianNames(source) {
    Array.prototype.forEach.call(document.querySelectorAll('.guardian-name-input'), function (el) {
      if (el !== source && el.value !== state.guardianName) el.value = state.guardianName;
    });
  }

  function buildDateField(docKey, label) {
    var input = h('input', {
      type: 'date',
      class: 'input input-date sign-date',
      id: docKey + 'Date',
      max: todaySeoul(),
      min: '1900-01-01'
    });
    input.value = todaySeoul();
    input.addEventListener('change', function () { syncDateInputs(); });
    return h('div', { class: 'field date-field' },
      h('label', { class: 'field-label', for: docKey + 'Date' }, label || '서명 날짜', h('span', { class: 'req', text: '*' })),
      input,
      h('p', { class: 'field-hint', text: '오늘 날짜가 자동으로 입력됩니다. 실제 서명 날짜로 수정할 수 있습니다.' }),
      h('p', { class: 'field-error js-err', role: 'alert', hidden: true })
    );
  }

  function syncDateInputs() { /* placeholder: 날짜는 각 입력값을 그대로 사용 */ }

  /* ── STEP 2 · 건강 진술서 ── */
  function buildHealthStep() {
    if (state.built[2] || !CONSENTS) return;
    state.built[2] = true;
    var d = CONSENTS.health;
    var root = $('healthBody');
    root.textContent = '';

    var card = h('div', { class: 'card doc-card' });

    card.appendChild(h('h3', { class: 'doc-title', text: 'PADI 건강 진술서 — 참가자의 기록' }));
    card.appendChild(h('p', { class: 'doc-lead', text: '참가자의 기록 (기밀 사항) · 서명하기 전에 주의 깊게 읽으십시오.' }));
    card.appendChild(h('div', { class: 'doc-text', text: d.notice }));
    card.appendChild(makeAgreeRow('hIntroAgree', '', { label: '위 건강 진술서 안내를 모두 읽었으며 이에 동의합니다. (서두 안내 동의)' }));

    card.appendChild(h('div', { class: 'doc-subhead' }, '다이버의 건강 내력 질의서'));
    card.appendChild(h('div', { class: 'doc-text', text: d.intro }));
    card.appendChild(makeAgreeRow('hGuideAgree', '', { label: '위 건강 내력 질의서 안내에 동의하고, 아래 34개 질문에 답하겠습니다.' }));

    /* 34개 문항 */
    var toolbar = h('div', { class: 'health-toolbar' },
      h('button', { type: 'button', class: 'btn-mini', id: 'allNoBtn', text: '모두 NO로 선택' }),
      h('span', { class: 'hint', id: 'allNoHint', text: '학생이 모든 항목을 직접 확인한 뒤 눌러 주세요.' })
    );
    card.appendChild(toolbar);

    var warnTop = h('div', { class: 'health-warning', id: 'healthWarning', role: 'status', hidden: true },
      h('strong', { id: 'healthWarningTitle' })
    );
    var warnList = h('span', { class: 'hw-list' });
    warnList.appendChild(document.createTextNode('선택 항목: '));
    warnList.appendChild(h('span', { id: 'healthYesList' }));
    warnTop.appendChild(warnList);
    card.appendChild(warnTop);

    var list = h('ol', { class: 'health-list', id: 'healthList' });
    for (var i = 0; i < HEALTH_Q_COUNT; i++) {
      var no = i + 1;
      var qText = String(d.questions[i] || '');
      var textWrap = h('div', { class: 'hq-text' },
        h('span', { class: 'hq-num', text: String(no) }),
        h('span', { class: 'hq-q', text: qText })
      );
      var yes = h('input', { type: 'radio', name: 'hq' + no, value: 'YES', id: 'hq' + no + '-yes' });
      var noOpt = h('input', { type: 'radio', name: 'hq' + no, value: 'NO', id: 'hq' + no + '-no' });
      var opts = h('div', { class: 'hq-options', role: 'radiogroup', 'aria-label': '질의 ' + no },
        h('label', { class: 'hq-opt hq-opt-yes', for: 'hq' + no + '-yes' }, yes, h('span', { text: 'YES' })),
        h('label', { class: 'hq-opt hq-opt-no', for: 'hq' + no + '-no' }, noOpt, h('span', { text: 'NO' }))
      );
      var li = h('li', { class: 'health-q', dataset: { q: String(no) } }, textWrap, opts);
      (function (qNo, liEl) {
        function handler(e) {
          var isYes = e.target.value === 'YES';
          liEl.classList.add('is-answered');
          liEl.classList.toggle('is-yes', isYes);
          updateHealthWarning();
        }
        yes.addEventListener('change', handler);
        noOpt.addEventListener('change', handler);
      })(no, li);
      list.appendChild(li);
    }
    card.appendChild(list);

    /* 하단 경고 배지 (같은 내용) */
    var warnBottom = h('div', { class: 'health-warning health-warning-bottom', id: 'healthWarningBottom', role: 'status', hidden: true });
    warnBottom.appendChild(h('strong', { id: 'healthWarningBottomTitle' }));
    var warnListBottom = h('span', { class: 'hw-list' });
    warnBottom.appendChild(warnListBottom);
    card.appendChild(warnBottom);

    card.appendChild(makeAgreeRow('hDeclAgree', d.declaration));

    card.appendChild(makeSignCard({ padKey: 'health:participant', title: '참가자 서명 (건강 진술서)' }));
    card.appendChild(buildDateField('h', '서명 날짜'));
    card.appendChild(makeGuardianBlock('health'));

    root.appendChild(card);

    /* 모두 NO 버튼 (두 번 눌러 확정) */
    var allNoBtn = $('allNoBtn');
    var confirmTimer = null;
    allNoBtn.addEventListener('click', function () {
      if (allNoBtn.dataset.confirm !== '1') {
        allNoBtn.dataset.confirm = '1';
        allNoBtn.classList.add('is-confirm');
        allNoBtn.textContent = '한 번 더 누르면 모두 NO로 선택';
        $('allNoHint').textContent = '34개 항목이 모두 NO로 바뀝니다. 바꾼 뒤 직접 확인해 주세요.';
        clearTimeout(confirmTimer);
        confirmTimer = setTimeout(resetAllNoButton, 5000);
        return;
      }
      resetAllNoButton();
      setAllHealthNo();
    });
  }

  function resetAllNoButton() {
    var btn = $('allNoBtn');
    if (!btn) return;
    btn.dataset.confirm = '0';
    btn.classList.remove('is-confirm');
    btn.textContent = '모두 NO로 선택';
    var hint = $('allNoHint');
    if (hint) hint.textContent = '학생이 모든 항목을 직접 확인한 뒤 눌러 주세요.';
  }

  function setAllHealthNo() {
    for (var i = 1; i <= HEALTH_Q_COUNT; i++) {
      var input = $('hq' + i + '-no');
      if (input) {
        input.checked = true;
        var li = input.closest('.health-q');
        if (li) { li.classList.add('is-answered'); li.classList.remove('is-yes'); }
      }
    }
    updateHealthWarning();
    var list = $('healthList');
    if (list) list.classList.remove('is-invalid');
  }

  function healthAnswers() {
    var out = [];
    for (var i = 1; i <= HEALTH_Q_COUNT; i++) {
      var checked = document.querySelector('input[name="hq' + i + '"]:checked');
      out.push({ no: i, q: CONSENTS ? CONSENTS.health.questions[i - 1] : '', a: checked ? checked.value : '' });
    }
    return out;
  }

  function healthYesNumbers() {
    return healthAnswers().filter(function (x) { return x.a === 'YES'; }).map(function (x) { return x.no; });
  }

  function updateHealthWarning() {
    var yes = healthYesNumbers();
    var warn = $('healthWarning');
    var warnBottom = $('healthWarningBottom');
    var msg = '⚠️ 의사의 진찰/승인이 필요한 항목 ' + yes.length + '건 선택됨 — 강사와 반드시 상의하세요';
    if (warn) {
      warn.hidden = yes.length === 0;
      var t = $('healthWarningTitle');
      if (t) t.textContent = msg;
      var l = $('healthYesList');
      if (l) l.textContent = yes.join(', ');
    }
    if (warnBottom) {
      warnBottom.hidden = yes.length === 0;
      warnBottom.querySelector('strong').textContent = msg;
      var lb = warnBottom.querySelector('.hw-list');
      if (lb) lb.textContent = '선택 항목: ' + yes.join(', ') + ' — 해당 항목을 의사와 상의한 뒤 다이빙하세요.';
    }
  }

  /* ── STEP 3 · 표준 안전 다이빙 수칙 ── */
  function buildSafetyStep() {
    if (state.built[3] || !CONSENTS) return;
    state.built[3] = true;
    var d = CONSENTS.safety;
    var root = $('safetyBody');
    root.textContent = '';

    var card = h('div', { class: 'card doc-card' });
    card.appendChild(h('h3', { class: 'doc-title', text: 'PADI표준 안전 다이빙 수칙 이해 진술서' }));
    card.appendChild(h('p', { class: 'doc-lead', text: '서명하기 전에 자세히 읽으십시오.' }));
    card.appendChild(h('div', { class: 'doc-text', text: d.notice }));
    card.appendChild(makeAgreeRow('sIntroAgree', '', { label: '위 안내를 읽었으며 이 진술서에 동의합니다. (서두 안내 동의)' }));

    /* 참여자 이름 문장 */
    var introP = h('p', { class: 'doc-sentence' });
    tokenizeInto(introP, d.intro);
    card.appendChild(introP);

    /* 전체 동의 편의 버튼 */
    var masterWrap = h('label', { class: 'check-row check-master', for: 'safetyAll' },
      h('input', { type: 'checkbox', id: 'safetyAll' }),
      h('span', { class: 'check-box', 'aria-hidden': 'true' }),
      h('span', { class: 'check-text', text: '10개 수칙 전체 동의' })
    );
    card.appendChild(masterWrap);

    var list = h('ol', { class: 'rule-list', id: 'safetyRules' });
    for (var i = 0; i < SAFETY_RULE_COUNT; i++) {
      var no = i + 1;
      var row = makeAgreeRow('sRule' + no, d.rules[i]);
      row.classList.add('rule-check');
      row.dataset.rule = String(no);
      list.appendChild(h('li', { class: 'rule-item' }, row));
    }
    card.appendChild(list);

    card.appendChild(h('div', { class: 'doc-subhead', text: '최종 이해 확인' }));
    card.appendChild(makeAgreeRow('sFinalAgree', d.final));

    card.appendChild(makeSignCard({ padKey: 'safety:participant', title: '참여자 서명 (안전 수칙 이해 진술서)', reuseFrom: 'health:participant' }));
    card.appendChild(buildDateField('s', '서명 날짜'));
    card.appendChild(makeGuardianBlock('safety'));

    root.appendChild(card);

    var master = $('safetyAll');
    master.addEventListener('change', function () {
      for (var k = 1; k <= SAFETY_RULE_COUNT; k++) {
        var cb = $('sRule' + k);
        if (cb) {
          cb.checked = master.checked;
          if (cb.checked) cb.closest('.check-row').classList.remove('is-invalid');
        }
      }
    });
    list.addEventListener('change', function (e) {
      if (!e.target.classList.contains('rule-check') && !(e.target.type === 'checkbox')) return;
      var all = true;
      for (var k = 1; k <= SAFETY_RULE_COUNT; k++) {
        if (!$('sRule' + k).checked) { all = false; break; }
      }
      master.checked = all;
    });
  }

  /* ── STEP 4 · 비-에이전시 고지 및 인정 동의서 ── */
  function buildNonAgencyStep() {
    if (state.built[4] || !CONSENTS) return;
    state.built[4] = true;
    var d = CONSENTS.nonAgency;
    var root = $('nonAgencyBody');
    root.textContent = '';

    var card = h('div', { class: 'card doc-card' });
    card.appendChild(h('h3', { class: 'doc-title', text: '비-에이전시 고지 및 인정 동의서' }));
    card.appendChild(h('p', { class: 'doc-lead', text: '서명을 하기 전에 아래 사항을 주의 깊게 읽고 모든 빈 칸을 채우시오.' }));

    card.appendChild(h('div', { class: 'doc-identity' },
      h('span', {}, '참여자 이름 ', h('b', { class: 'fill-name', text: currentName() || '(1단계 성명)' })),
      h('span', {}, '이메일 ', h('b', { class: 'fill-email', text: currentEmail() || '(1단계 이메일)' }))
    ));

    card.appendChild(h('div', { class: 'doc-subhead' }, d.part1Title));
    for (var i = 0; i < d.part1.length; i++) {
      card.appendChild(makeAgreeRow('naItem' + i, d.part1[i]));
    }

    card.appendChild(h('div', { class: 'doc-subhead' }, d.part2Title));
    var part2Wrap = h('div', { class: 'consent-list-flat' });
    for (var j = 0; j < d.part2.length; j++) {
      part2Wrap.appendChild(makeAgreeRow('naItem' + (i + j), d.part2[j]));
    }
    card.appendChild(part2Wrap);

    card.appendChild(h('div', { class: 'doc-identity' },
      h('span', {}, '서명 이메일 ', h('b', { class: 'fill-email', text: currentEmail() || '(1단계 이메일)' }), ' — 1단계 이메일이 자동 입력됩니다.')
    ));

    card.appendChild(makeSignCard({ padKey: 'nonAgency:participant', title: '참가자 서명 (비-에이전시 고지 및 인정 동의서)', reuseFrom: 'health:participant' }));
    card.appendChild(buildDateField('na', '서명 날짜'));
    card.appendChild(makeGuardianBlock('nonAgency'));

    root.appendChild(card);
  }

  /* ── STEP 5 · 책임 면제와 위험 가정 동의서 ── */
  function buildLiabilityStep() {
    if (state.built[5] || !CONSENTS) return;
    state.built[5] = true;
    var d = CONSENTS.liability;
    var root = $('liabilityBody');
    root.textContent = '';

    var card = h('div', { class: 'card doc-card' });
    card.appendChild(h('h3', { class: 'doc-title', text: 'PADI책임 면제와 위험 가정 동의서' }));
    card.appendChild(h('p', { class: 'doc-lead', text: '서명하기 전에 아래 사항을 주의 깊게 읽고 모든 빈칸을 채우시오.' }));
    card.appendChild(h('div', { class: 'doc-identity' },
      h('span', {}, '활동 장소 ', h('b', { text: '제주 범섬' })),
      h('span', {}, '담당 ', h('b', { text: '강사 이명욱' })),
      h('span', {}, '참여자 ', h('b', { class: 'fill-name', text: currentName() || '(1단계 성명)' }))
    ));

    var listWrap = h('div', { class: 'consent-list-flat' });

    /* item 0 — 참여 활동 문장 (활동 입력칸 포함) */
    var first = d.items[0];
    var bodyText = h('div', { class: 'consent-item-text' });
    tokenizeInto(bodyText, first);
    var firstRow = h('div', { class: 'consent-item' },
      bodyText,
      makeAgreeRow('lbItem0', '', { label: '위 참여 활동 문장을 확인하고 이에 동의합니다.' })
    );
    listWrap.appendChild(firstRow);

    /* items 1..7 */
    for (var i = 1; i < d.items.length; i++) {
      listWrap.appendChild(makeAgreeRow('lbItem' + i, d.items[i]));
    }
    card.appendChild(listWrap);

    card.appendChild(makeSignCard({ padKey: 'liability:participant', title: '참가자 서명 (책임 면제와 위험 가정 동의서)', reuseFrom: 'health:participant' }));
    card.appendChild(buildDateField('lb', '서명 날짜'));
    card.appendChild(makeGuardianBlock('liability'));

    root.appendChild(card);
  }

  /* ═══════════════════════════════════════════════════════════════
     미성년자 판정 · 보호자 영역 표시
     ═══════════════════════════════════════════════════════════════ */
  function updateMinorState() {
    var minor = isMinorBirth($( 'birthDate' ).value);
    state.minor = minor;
    Array.prototype.forEach.call(document.querySelectorAll('.guardian-block'), function (block) {
      block.hidden = !minor;
    });
    if (!minor) {
      /* 성인이면 보호자 입력값 초기화 대신 숨김만 유지 (오입력 방지) */
    }
    syncIdentityFills();
  }

  /* ═══════════════════════════════════════════════════════════════
     단계별 검증
     ═══════════════════════════════════════════════════════════════ */
  function stepErrEls(step) {
    return {
      box: $('step' + step + 'Error'),
      title: $('step' + step + 'ErrorTitle'),
      list: $('step' + step + 'ErrorList')
    };
  }

  function clearStepError(step) {
    var e = stepErrEls(step);
    if (e.box) e.box.hidden = true;
    if (e.list) e.list.textContent = '';
    var panel = $('step' + step);
    if (panel) {
      Array.prototype.forEach.call(panel.querySelectorAll('.is-invalid'), function (n) { n.classList.remove('is-invalid'); });
      Array.prototype.forEach.call(panel.querySelectorAll('.field-error.js-err'), function (n) { n.textContent = ''; n.hidden = true; });
    }
  }

  function showStepError(step, messages) {
    var e = stepErrEls(step);
    if (!e.box) return;
    e.title.textContent = '확인이 필요한 항목이 ' + messages.length + '개 있습니다.';
    e.list.textContent = '';
    messages.forEach(function (m) {
      e.list.appendChild(h('li', { text: m }));
    });
    e.box.hidden = false;
    try { e.box.focus({ preventScroll: true }); } catch (ignore) {}
    e.box.scrollIntoView({ block: 'center', behavior: 'auto' });
  }

  function markRowInvalid(id) {
    var cb = $(id);
    if (!cb) return;
    var row = cb.closest('.check-row');
    if (row) row.classList.add('is-invalid');
  }

  function validateStep1() {
    clearAllErrors();
    var errors = validateAll();
    var keys = FIELD_ORDER.filter(function (k) { return !!errors[k]; });
    if (keys.length) {
      keys.forEach(function (k) { showFieldError(k, errors[k]); });
      showErrorSummary(errors);
      els.errorSummary.scrollIntoView({ block: 'center', behavior: 'auto' });
      try { els.errorSummary.focus({ preventScroll: true }); } catch (e) {}
      return false;
    }
    return true;
  }

  function guardSignature(step, msgs, padKey, label, prefix) {
    var pad = state.pads[padKey];
    if (!pad || !pad.hasInk) {
      msgs.push(label + '를 해 주세요.');
      setPadError(padKey, label + '가 필요합니다.');
    }
  }

  function guardDate(step, msgs, docKey, labelEl) {
    var input = $(docKey + 'Date');
    var errEl = input ? input.closest('.field').querySelector('.js-err') : null;
    if (!input || !validSignDate(input.value)) {
      msgs.push((labelEl || '서명 날짜') + '를 올바르게 입력해 주세요.');
      if (input) input.classList.add('is-invalid');
      if (errEl) { errEl.textContent = '오늘 이전의 올바른 날짜를 입력해 주세요.'; errEl.hidden = false; }
      return false;
    }
    return true;
  }

  function guardGuardian(step, msgs, docKey, labelPrefix) {
    if (!state.minor) return;
    var nameInput = $('guardian-' + docKey);
    if (!nameInput || !nameInput.value.trim()) {
      msgs.push(labelPrefix + ' 보호자 성명을 입력해 주세요.');
      if (nameInput) nameInput.classList.add('is-invalid');
    }
    guardSignature(step, msgs, docKey + ':guardian', labelPrefix + ' 보호자 서명', '');
  }

  function validateStep2() {
    if (!CONSENTS) return false;
    clearStepError(2);
    setPadError('health:participant', '');
    setPadError('health:guardian', '');
    var msgs = [];

    var intro = $('hIntroAgree');
    if (!intro.checked) { msgs.push('건강 진술서 서두 안내에 동의해 주세요.'); markRowInvalid('hIntroAgree'); }
    var guide = $('hGuideAgree');
    if (!guide.checked) { msgs.push('건강 내력 질의서 안내에 동의해 주세요.'); markRowInvalid('hGuideAgree'); }

    var ans = healthAnswers();
    var missing = ans.filter(function (x) { return !x.a; }).map(function (x) { return x.no; });
    if (missing.length) {
      msgs.push('건강 내력 질의서 ' + missing.length + '개 항목에 아직 답하지 않았습니다. (번호: ' + missing.join(', ') + ')');
      var list = $('healthList');
      if (list) list.classList.add('is-invalid');
      missing.forEach(function (no) {
        var li = document.querySelector('.health-q[data-q="' + no + '"]');
        if (li) li.classList.add('is-invalid');
      });
    }

    var decl = $('hDeclAgree');
    if (!decl.checked) { msgs.push('건강 내력 정보의 정확성 서약에 동의해 주세요.'); markRowInvalid('hDeclAgree'); }

    guardSignature(2, msgs, 'health:participant', '참가자 서명');
    guardDate(2, msgs, 'h', '서명 날짜');
    guardGuardian(2, msgs, 'health', '건강 진술서');

    if (msgs.length) { showStepError(2, msgs); return false; }
    return true;
  }

  function validateStep3() {
    if (!CONSENTS) return false;
    clearStepError(3);
    setPadError('safety:participant', '');
    setPadError('safety:guardian', '');
    var msgs = [];

    var intro = $('sIntroAgree');
    if (!intro.checked) { msgs.push('안전 수칙 이해 진술서 서두 안내에 동의해 주세요.'); markRowInvalid('sIntroAgree'); }

    var missingRules = [];
    for (var i = 1; i <= SAFETY_RULE_COUNT; i++) {
      var cb = $('sRule' + i);
      if (!cb.checked) { missingRules.push(i); markRowInvalid('sRule' + i); }
    }
    if (missingRules.length) msgs.push('안전 수칙 ' + missingRules.length + '개에 아직 동의하지 않았습니다. (번호: ' + missingRules.join(', ') + ')');

    var fin = $('sFinalAgree');
    if (!fin.checked) { msgs.push('안전 수칙의 중요성과 목적에 대한 최종 이해 확인에 동의해 주세요.'); markRowInvalid('sFinalAgree'); }

    guardSignature(3, msgs, 'safety:participant', '참여자 서명');
    guardDate(3, msgs, 's', '서명 날짜');
    guardGuardian(3, msgs, 'safety', '안전 수칙 진술서');

    if (msgs.length) { showStepError(3, msgs); return false; }
    return true;
  }

  function validateStep4() {
    if (!CONSENTS) return false;
    clearStepError(4);
    setPadError('nonAgency:participant', '');
    setPadError('nonAgency:guardian', '');
    var msgs = [];

    var missing = [];
    for (var i = 0; i < NON_AGENCY_ITEM_COUNT; i++) {
      var cb = $('naItem' + i);
      if (!cb.checked) { missing.push(i + 1); markRowInvalid('naItem' + i); }
    }
    if (missing.length) msgs.push('비-에이전시 고지 및 책임 면제 항목 ' + missing.length + '개에 아직 동의하지 않았습니다. (번호: ' + missing.join(', ') + ')');

    guardSignature(4, msgs, 'nonAgency:participant', '참가자 서명');
    guardDate(4, msgs, 'na', '서명 날짜');
    guardGuardian(4, msgs, 'nonAgency', '비-에이전시 고지 동의서');

    if (msgs.length) { showStepError(4, msgs); return false; }
    return true;
  }

  function validateStep5() {
    if (!CONSENTS) return false;
    clearStepError(5);
    setPadError('liability:participant', '');
    setPadError('liability:guardian', '');
    var msgs = [];

    var missing = [];
    for (var i = 0; i < LIABILITY_ITEM_COUNT; i++) {
      var cb = $('lbItem' + i);
      if (!cb.checked) { missing.push(i + 1); markRowInvalid('lbItem' + i); }
    }
    if (missing.length) msgs.push('책임 면제와 위험 가정 동의서 항목 ' + missing.length + '개에 아직 동의하지 않았습니다. (번호: ' + missing.join(', ') + ')');

    guardSignature(5, msgs, 'liability:participant', '참가자 서명');
    guardDate(5, msgs, 'lb', '서명 날짜');
    guardGuardian(5, msgs, 'liability', '책임 면제 동의서');

    if (msgs.length) { showStepError(5, msgs); return false; }
    return true;
  }

  function validateStep(step) {
    if (step === 1) return validateStep1();
    if (step === 2) return validateStep2();
    if (step === 3) return validateStep3();
    if (step === 4) return validateStep4();
    if (step === 5) return validateStep5();
    return true;
  }

  /* ═══════════════════════════════════════════════════════════════
     위저드 진행 (스테퍼)
     ═══════════════════════════════════════════════════════════════ */
  function updateStepper() {
    Array.prototype.forEach.call(document.querySelectorAll('.stepper-item'), function (item) {
      var n = Number(item.dataset.step);
      item.classList.toggle('is-current', n === state.step);
      item.classList.toggle('is-done', !!state.completed[n] && n !== state.step);
      var btn = item.querySelector('.step-btn');
      if (btn) {
        btn.disabled = n > state.maxStepReached;
        if (n === state.step) btn.setAttribute('aria-current', 'step');
        else btn.removeAttribute('aria-current');
      }
    });
    if (els.stepStatus) {
      els.stepStatus.textContent = state.step + ' / ' + TOTAL_STEPS + ' 단계 · ' + STEP_LONG[state.step - 1];
    }
  }

  function goToStep(n) {
    if (n < 1 || n > TOTAL_STEPS) return;
    if (n > state.maxStepReached) return;
    state.step = n;
    for (var i = 1; i <= TOTAL_STEPS; i++) {
      var panel = $('step' + i);
      if (panel) panel.hidden = (i !== n);
    }
    if (els.prevBtn) els.prevBtn.hidden = (n === 1);
    if (els.nextBtn) els.nextBtn.hidden = (n === TOTAL_STEPS);
    if (els.submitBtn) els.submitBtn.hidden = (n !== TOTAL_STEPS);
    updateStepper();
    refreshReuseButtons();

    /* 현재 단계의 날짜 기본값·이름 표기 갱신 */
    if (n === 2) { buildHealthStep(); refreshDateInput($('hDate')); }
    if (n === 3) { buildSafetyStep(); refreshDateInput($('sDate')); }
    if (n === 4) { buildNonAgencyStep(); refreshDateInput($('naDate')); }
    if (n === 5) { buildLiabilityStep(); refreshDateInput($('lbDate')); }
    syncIdentityFills();
    window.scrollTo(0, 0);
  }

  function refreshDateInput(input) {
    if (!input) return;
    if (!input.value) input.value = todaySeoul();
    input.max = todaySeoul();
  }

  function handleNext() {
    var step = state.step;
    if (step >= TOTAL_STEPS) return;
    if (!validateStep(step)) return;
    state.completed[step] = true;
    if (step + 1 > state.maxStepReached) state.maxStepReached = step + 1;
    goToStep(step + 1);
  }

  function handlePrev() {
    if (state.step <= 1) return;
    goToStep(state.step - 1);
  }

  /* ═══════════════════════════════════════════════════════════════
     제출 페이로드
     ═══════════════════════════════════════════════════════════════ */
  function numOrEmpty(v) {
    v = String(v || '').trim();
    if (v === '') return '';
    var n = Number(v);
    return isFinite(n) ? n : '';
  }

  function radioValue(name) {
    var checked = document.querySelector('input[name="' + name + '"]:checked');
    return checked ? checked.value : '';
  }

  function padData(key) {
    var pad = state.pads[key];
    return pad ? pad.toDataURL() : '';
  }

  function collectPayload() {
    var p = state.photo;
    return {
      nameKo: getValue('nameKo').trim(),
      nameEn: getValue('nameEn').trim().replace(/\s+/g, ' '),
      email: getValue('email').trim(),
      birthDate: getValue('birthDate'),
      address: getValue('address').trim(),
      phone: formatPhone(getValue('phone')),
      maritalStatus: radioValue('maritalStatus'),
      gender: radioValue('gender'),
      job: getValue('job').trim(),
      referrer: getValue('referrer').trim(),
      emergencyName: getValue('emergencyName').trim(),
      relation: getValue('relation').trim(),
      emergencyPhone: formatPhone(getValue('emergencyPhone')),
      emergencyAddress: getValue('emergencyAddress').trim(),
      heightCm: numOrEmpty(getValue('heightCm')),
      weightKg: numOrEmpty(getValue('weightKg')),
      shoeMm: numOrEmpty(getValue('shoeMm')),
      consent: !!els.consent.checked,
      consentAt: els.consent.checked ? new Date().toISOString() : '',
      photo: p ? {
        fileName: p.originalName,
        originalFileName: p.originalName,
        originalMimeType: p.originalType,
        originalSizeBytes: p.originalSize,
        mimeType: 'image/jpeg',
        width: p.width,
        height: p.height,
        resizedBytes: p.bytes,
        dataBase64: p.base64
      } : null,
      meta: {
        form: 'PADI 학생기록파일 + 필수 동의서 4종 (기밀사항)',
        appVersion: APP_VERSION,
        submittedFrom: location.origin + location.pathname
      }
    };
  }

  function collectConsentsPayload() {
    if (!CONSENTS) return null;
    var minor = state.minor;
    var gName = minor ? state.guardianName.trim() : '';

    var hAns = healthAnswers();
    var yesItems = hAns.filter(function (x) { return x.a === 'YES'; }).map(function (x) { return x.no; });

    var health = {
      minor: minor,
      yesCount: yesItems.length,
      yesItems: yesItems,
      answers: hAns,
      introAgreed: !!$('hIntroAgree').checked,
      guideAgreed: !!$('hGuideAgree').checked,
      declarationAgreed: !!$('hDeclAgree').checked,
      signaturePng: padData('health:participant'),
      signDate: $('hDate').value,
      guardianName: gName,
      guardianSignaturePng: minor ? padData('health:guardian') : ''
    };

    var rules = [];
    for (var i = 1; i <= SAFETY_RULE_COUNT; i++) rules.push(!!$('sRule' + i).checked);
    var safety = {
      minor: minor,
      introAgreed: !!$('sIntroAgree').checked,
      rules: rules,
      finalAgreed: !!$('sFinalAgree').checked,
      signaturePng: padData('safety:participant'),
      signDate: $('sDate').value,
      guardianName: gName,
      guardianSignaturePng: minor ? padData('safety:guardian') : ''
    };

    var naItems = [];
    for (var j = 0; j < NON_AGENCY_ITEM_COUNT; j++) naItems.push(!!$('naItem' + j).checked);
    var nonAgency = {
      minor: minor,
      items: naItems,
      signaturePng: padData('nonAgency:participant'),
      signDate: $('naDate').value,
      guardianName: gName,
      guardianSignaturePng: minor ? padData('nonAgency:guardian') : ''
    };

    var lbItems = [];
    for (var k = 0; k < LIABILITY_ITEM_COUNT; k++) lbItems.push(!!$('lbItem' + k).checked);
    var activityInput = $('liabActivity');
    var liability = {
      minor: minor,
      extraActivity: activityInput ? activityInput.value.trim() : '',
      items: lbItems,
      signaturePng: padData('liability:participant'),
      signDate: $('lbDate').value,
      guardianName: gName,
      guardianSignaturePng: minor ? padData('liability:guardian') : ''
    };

    return { health: health, safety: safety, nonAgency: nonAgency, liability: liability };
  }

  /* ═══════════════════════════════════════════════════════════════
     제출
     ═══════════════════════════════════════════════════════════════ */
  function setSubmitting(on) {
    state.submitting = on;
    els.submitBtn.disabled = on;
    els.form.setAttribute('aria-busy', on ? 'true' : 'false');
    var spinner = els.submitBtn.querySelector('.btn-spinner');
    if (spinner) spinner.hidden = !on;
    els.submitLabel.textContent = on ? '전송 중…' : '5종 서류 제출하기';
  }

  function hideSubmitError() {
    els.submitError.hidden = true;
  }

  function showSubmitError(detail) {
    els.submitErrorText.textContent = '인터넷 연결을 확인한 뒤 다시 제출해 주세요. 입력한 내용은 이 화면에 그대로 남아 있습니다.' + (detail ? ' (' + detail + ')' : '');
    els.submitError.hidden = false;
    try { els.submitError.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    els.submitError.scrollIntoView({ block: 'center', behavior: 'auto' });
  }

  function postToSheet(payload) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (controller) timer = setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);

    return fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      redirect: 'follow',
      cache: 'no-store',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then(function (text) {
      try { return JSON.parse(text); }
      catch (e) { throw new Error('서버 응답을 해석할 수 없습니다.'); }
    }).catch(function (err) {
      if (err && err.name === 'AbortError') throw new Error('응답 시간 초과');
      throw err;
    }).finally(function () {
      if (timer) clearTimeout(timer);
    });
  }

  function handleSubmit(ev) {
    ev.preventDefault();
    if (state.submitting) return;

    /* 5단계 이전에서 Enter/제출이 눌리면 다음 단계로 이동 */
    if (state.step < TOTAL_STEPS) {
      handleNext();
      return;
    }

    hideSubmitError();

    /* 전체 5단계 검증 */
    var ok = true;
    for (var s = 1; s <= TOTAL_STEPS; s++) {
      if (!validateStep(s)) {
        ok = false;
        if (s !== state.step) {
          if (s <= state.maxStepReached) goToStep(s);
          else goToStep(state.step);
        }
        break;
      }
    }
    if (!ok) return;

    var payload = collectPayload();
    var consents = collectConsentsPayload();
    payload.consents = consents;
    var now = new Date();

    /* ── 데모(미리보기) 모드 ── */
    if (!IS_LIVE) {
      var p = seoulParts(now);
      state.result = {
        mode: 'demo',
        id: 'DEMO-' + p.year.slice(2) + p.month + p.day + '-' + randomCode(4),
        timestamp: formatDateTimeSeoul(now),
        payload: payload,
        consents: consents,
        serverConsents: null
      };
      showResult();
      return;
    }

    /* ── Google 시트 전송 ── */
    setSubmitting(true);
    postToSheet(payload).then(function (res) {
      if (!res || res.ok !== true) {
        throw new Error((res && res.error) ? String(res.error) : '서버가 저장을 거부했습니다.');
      }
      state.result = {
        mode: 'live',
        id: res.id ? String(res.id) : '-',
        timestamp: res.timestamp ? String(res.timestamp) : formatDateTimeSeoul(new Date()),
        payload: payload,
        consents: consents,
        serverConsents: res.consents || null,
        serverVersion: res.version || ''
      };
      setSubmitting(false);
      showResult();
    }).catch(function (err) {
      setSubmitting(false);
      var detail = err && err.message ? String(err.message) : '';
      if (detail.length > 120) detail = detail.slice(0, 120) + '…';
      showSubmitError(detail);
    });
  }

  /* ═══════════════════════════════════════════════════════════════
     결과 화면
     ═══════════════════════════════════════════════════════════════ */
  function maskEnglishName(v) {
    v = String(v || '').trim();
    if (!v) return '-';
    return v.split(' ').map(function (word) {
      if (word.length <= 1) return word;
      if (word.length === 2) return word[0] + '.';
      return word[0] + '*'.repeat(Math.min(word.length - 2, 3)) + word[word.length - 1];
    }).join(' ');
  }

  function maskEmail(v) {
    v = String(v || '').trim();
    var at = v.indexOf('@');
    if (at < 0) return maskName(v);
    var local = v.slice(0, at);
    var domain = v.slice(at + 1);
    var keep = local.slice(0, Math.min(2, Math.max(1, local.length - 1)));
    return keep + '***@' + domain;
  }

  function maskBirth(v) {
    v = String(v || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return v || '-';
    return v.slice(0, 4) + '-**-**';
  }

  function maskPhone(v) {
    var d = digits(v);
    if (!d) return '-';
    if (d.length < 8) return d.slice(0, 2) + '****';
    return d.slice(0, 3) + '-****-' + d.slice(-4);
  }

  function maskAddress(v) {
    v = String(v || '').trim();
    if (!v) return '-';
    var head = v.slice(0, Math.min(9, v.length));
    return head + ' … (상세 주소 가림)';
  }

  function summaryItems(payload) {
    return [
      ['01 성명 (한글)', maskName(payload.nameKo)],
      ['02 영문 성명', maskEnglishName(payload.nameEn)],
      ['03 이메일', maskEmail(payload.email)],
      ['04 생년월일', maskBirth(payload.birthDate)],
      ['05 주소', maskAddress(payload.address)],
      ['06 연락처', maskPhone(payload.phone)],
      ['07 결혼여부', payload.maritalStatus || '-'],
      ['08 성별', payload.gender || '-'],
      ['09 직업', payload.job || '-'],
      ['10 소개한 사람', payload.referrer || '-'],
      ['11 비상연락인 성명', maskName(payload.emergencyName)],
      ['12 관계', payload.relation || '-'],
      ['13 비상 연락처', maskPhone(payload.emergencyPhone)],
      ['14 비상 연락처 주소', maskAddress(payload.emergencyAddress)],
      ['15 신장', payload.heightCm !== '' ? payload.heightCm + ' cm' : '-'],
      ['16 체중', payload.weightKg !== '' ? payload.weightKg + ' kg' : '-'],
      ['17 신발사이즈', payload.shoeMm !== '' ? payload.shoeMm + ' mm' : '-']
    ];
  }

  function renderSummary(payload) {
    els.summaryList.textContent = '';
    summaryItems(payload).forEach(function (pair) {
      var row = document.createElement('div');
      row.className = 'summary-row';
      var dt = document.createElement('dt');
      dt.textContent = pair[0];
      var dd = document.createElement('dd');
      dd.textContent = pair[1];
      row.appendChild(dt);
      row.appendChild(dd);
      els.summaryList.appendChild(row);
    });
    var row = document.createElement('div');
    row.className = 'summary-row';
    var dt = document.createElement('dt');
    dt.textContent = '증명사진';
    var dd = document.createElement('dd');
    if (payload.photo && state.photo) {
      var img = document.createElement('img');
      img.className = 'summary-thumb';
      img.alt = '증명사진 (가림 표시 없음)';
      img.src = state.photo.dataUrl;
      dd.appendChild(img);
      var cap = document.createElement('span');
      cap.className = 'summary-cap';
      cap.textContent = '첨부됨 · ' + payload.photo.width + '×' + payload.photo.height + 'px · ' + formatBytes(payload.photo.resizedBytes);
      dd.appendChild(cap);
    } else {
      dd.textContent = '-';
    }
    row.appendChild(dt);
    row.appendChild(dd);
    els.summaryList.appendChild(row);
  }

  function renderResultDocs(r) {
    var c = r.consents || {};
    var health = c.health || {};
    var yesItems = health.yesItems || [];

    /* 건강진술서 YES 경고 */
    if (els.resultHealthBanner) {
      if ((health.yesCount || 0) > 0) {
        els.resultHealthBanner.hidden = false;
        els.resultHealthTitle.textContent = '⚠️ 의사의 진찰/승인이 필요한 항목 ' + health.yesCount + '건 선택됨 — 강사와 반드시 상의하세요';
        els.resultHealthText.textContent = '건강 진술서 YES 선택 항목: ' + yesItems.join(', ') + '번';
      } else {
        els.resultHealthBanner.hidden = true;
      }
    }

    /* 5종 서류 체크리스트 */
    if (els.docChecklist) {
      els.docChecklist.textContent = '';
      var minorNote = health.minor ? ' · 미성년자 보호자 서명 포함' : '';
      var items = [
        {
          title: 'PADI 학생기록파일 (기밀사항)',
          meta: '기본 항목 17개 + 증명사진 첨부 · 개인정보 수집·이용 동의',
          warn: false
        },
        {
          title: 'PADI 건강 진술서 — 참가자의 기록 (기밀 사항)',
          meta: '34개 질의 응답 · YES ' + (health.yesCount || 0) + '건' + (yesItems.length ? ' (' + yesItems.join(', ') + ')' : '') + ' · 전자서명 · 서명일 ' + (health.signDate || '-') + minorNote,
          warn: yesItems.length > 0
        },
        {
          title: 'PADI표준 안전 다이빙 수칙 이해 진술서',
          meta: '10개 수칙 동의 · 최종 이해 확인 · 전자서명 · 서명일 ' + ((c.safety || {}).signDate || '-') + minorNote,
          warn: false
        },
        {
          title: '비-에이전시 고지 및 인정 동의서',
          meta: '12개 항목 동의 (비-에이전시 고지 2 · 책임 면제 10) · 전자서명 · 서명일 ' + ((c.nonAgency || {}).signDate || '-') + minorNote,
          warn: false
        },
        {
          title: 'PADI책임 면제와 위험 가정 동의서',
          meta: '제주 범섬 · 강사 이명욱 · 8개 항목 동의' + ((c.liability || {}).extraActivity ? ' · 추가활동: ' + c.liability.extraActivity : '') + ' · 전자서명 · 서명일 ' + ((c.liability || {}).signDate || '-') + minorNote,
          warn: false
        }
      ];
      items.forEach(function (it, idx) {
        var li = h('li', { class: it.warn ? 'is-warn' : '' },
          h('span', { class: 'dc-check', text: it.warn ? '!' : '✓' }),
          h('div', { class: 'dc-body' },
            h('p', { class: 'dc-title', text: (idx + 1) + '. ' + it.title }),
            h('p', { class: 'dc-meta', text: it.meta })
          )
        );
        els.docChecklist.appendChild(li);
      });
    }

    /* 서버(구버전)가 동의서를 저장하지 못한 경우 안내 */
    if (els.resultPartial) {
      if (r.mode === 'live') {
        var sc = r.serverConsents;
        if (!sc) {
          els.resultPartial.hidden = false;
        } else if (sc.failed && sc.failed.length) {
          els.resultPartial.hidden = false;
          els.resultPartial.querySelector('strong').textContent = '동의서 일부를 시트에 저장하지 못했습니다.';
          els.resultPartial.querySelector('span').textContent = '저장된 항목: ' + (sc.saved || []).join(', ') + ' · 실패: ' + sc.failed.map(function (f) { return f.key + ' (' + f.error + ')'; }).join(', ');
        } else {
          els.resultPartial.hidden = true;
        }
      } else {
        els.resultPartial.hidden = true;
      }
    }
  }

  function showResult() {
    var r = state.result;
    if (!r) return;

    els.form.hidden = true;
    els.demoBanner.hidden = true;
    els.resultView.hidden = false;
    window.scrollTo(0, 0);

    if (r.mode === 'live') {
      var sc = r.serverConsents;
      var consentSaved = !!sc && (!sc.failed || sc.failed.length === 0);
      els.resultIcon.classList.remove('is-demo');
      els.resultMode.classList.remove('is-demo');
      els.resultNotice.hidden = true;
      if (consentSaved) {
        els.resultMode.textContent = '5종 서류 시트 전송 완료';
        els.resultTitle.textContent = '제출이 완료되었습니다';
        els.resultSub.textContent = '학생기록파일과 PADI 필수 동의서 4종이 안전하게 접수되었습니다. 담당 강사가 확인 후 연락드립니다.';
      } else {
        els.resultMode.textContent = '학생기록 시트 저장 완료';
        els.resultTitle.textContent = '학생기록이 접수되었습니다';
        els.resultSub.textContent = '학생기록파일은 시트에 저장되었습니다. 동의서 4종은 Google Apps Script를 v2.0으로 재배포한 뒤 다시 제출해야 시트에 함께 저장됩니다.';
      }
    } else {
      els.resultIcon.classList.add('is-demo');
      els.resultMode.classList.add('is-demo');
      els.resultMode.textContent = '데모(미리보기) 모드';
      els.resultTitle.textContent = '미리보기 제출 내역이 정리되었습니다';
      els.resultSub.textContent = '아직 Google 시트에 연결되지 않아 서버로 전송되지 않았습니다. 아래에서 제출 내역을 확인하고 JSON 또는 A4 인쇄(PDF)로 저장할 수 있습니다.';
      els.resultNotice.hidden = false;
    }

    els.resultId.textContent = r.id;
    els.resultTime.textContent = r.timestamp;
    renderResultDocs(r);
    renderSummary(r.payload);
    renderPrintSheet(r);
    renderPrintDocs(r);

    try { els.resultTitle.setAttribute('tabindex', '-1'); els.resultTitle.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }

  /* ═══════════════════════════════════════════════════════════════
     인쇄 시트 (학생기록 + 동의서 4종)
     ═══════════════════════════════════════════════════════════════ */
  function printSections(payload) {
    return [
      {
        title: '기본 정보',
        rows: [
          ['01', '성명', payload.nameKo + ' / ' + payload.nameEn],
          ['02', '이메일', payload.email],
          ['03', '생년월일', payload.birthDate],
          ['04', '주소', payload.address],
          ['05', '연락처', payload.phone]
        ]
      },
      {
        title: '신상 정보',
        rows: [
          ['06', '결혼여부', payload.maritalStatus],
          ['07', '성별', payload.gender],
          ['08', '직업', payload.job],
          ['09', '소개한 사람', payload.referrer]
        ]
      },
      {
        title: '비상연락망',
        rows: [
          ['10', '비상연락인 성명', payload.emergencyName],
          ['11', '관계', payload.relation],
          ['12', '비상 연락처', payload.emergencyPhone],
          ['13', '비상 연락처 주소', payload.emergencyAddress]
        ]
      },
      {
        title: '신체 정보',
        rows: [
          ['14', '신장', payload.heightCm !== '' ? payload.heightCm + ' cm' : '-'],
          ['15', '체중', payload.weightKg !== '' ? payload.weightKg + ' kg' : '-'],
          ['16', '신발사이즈', payload.shoeMm !== '' ? payload.shoeMm + ' mm' : '-']
        ]
      },
      {
        title: '증명사진',
        rows: [
          ['17', '증명사진', payload.photo
            ? '첨부 사진 참조 · 원본 ' + payload.photo.originalFileName + ' (' + payload.photo.originalMimeType + ') · 저장 ' + payload.photo.width + '×' + payload.photo.height + 'px JPEG'
            : '-']
        ]
      }
    ];
  }

  function renderPrintSheet(r) {
    var p = r.payload;
    els.psId.textContent = r.id;
    els.psTime.textContent = r.timestamp;
    els.psMode.textContent = r.mode === 'live' ? 'Google 시트 전송 완료' : '데모(미리보기) — 시트 미전송';

    els.psTable.textContent = '';
    printSections(p).forEach(function (sec) {
      var secTr = document.createElement('tr');
      secTr.className = 'ps-section';
      var secTd = document.createElement('td');
      secTd.colSpan = 2;
      secTd.textContent = sec.title;
      secTr.appendChild(secTd);
      els.psTable.appendChild(secTr);

      sec.rows.forEach(function (row) {
        var tr = document.createElement('tr');
        var th = document.createElement('th');
        th.scope = 'row';
        var num = document.createElement('span');
        num.className = 'ps-num';
        num.textContent = row[0];
        th.appendChild(num);
        th.appendChild(document.createTextNode(row[1]));
        var td = document.createElement('td');
        td.textContent = row[2] === '' || row[2] === undefined || row[2] === null ? '-' : String(row[2]);
        tr.appendChild(th);
        tr.appendChild(td);
        els.psTable.appendChild(tr);
      });
    });

    var frame = els.psPhotoImg.parentElement;
    if (state.photo && state.photo.dataUrl) {
      els.psPhotoImg.src = state.photo.dataUrl;
      if (frame) frame.classList.add('has-img');
    } else {
      els.psPhotoImg.removeAttribute('src');
      if (frame) frame.classList.remove('has-img');
    }

    els.psConsent.textContent = '개인정보 수집·이용 동의: ' + (p.consent ? '동의함' : '미동의')
      + ' · 동의 시각 ' + r.timestamp
      + ' · 수집 항목: 성명, 이메일, 생년월일, 주소, 연락처, 결혼여부, 성별, 직업, 소개한 사람, 비상연락망, 신체 정보, 증명사진, PADI 동의서 4종';
  }

  function psSigBox(label, dataUrl, extra) {
    var box = h('div', { class: 'ps-sig' });
    box.appendChild(h('span', { class: 'ps-sig-label', text: label }));
    if (dataUrl) {
      box.appendChild(h('img', { src: dataUrl, alt: label + ' 서명' }));
    } else {
      box.appendChild(h('span', { class: 'ps-sig-none' }));
    }
    if (extra) box.appendChild(h('span', { class: 'ps-sig-val', text: extra }));
    return box;
  }

  function psDocHead(eyebrow, title, metaText) {
    return h('header', { class: 'ps-doc-head' },
      h('p', { class: 'ps-doc-eyebrow', text: eyebrow }),
      h('h2', { text: title }),
      h('p', { class: 'ps-doc-meta', text: metaText })
    );
  }

  function renderPrintDocs(r) {
    var root = els.psDocs;
    if (!root) return;
    root.textContent = '';
    var c = r.consents;
    if (!c || !CONSENTS) return;

    var name = r.payload.nameKo;
    var birth = r.payload.birthDate;
    var minor = c.health && c.health.minor;
    var minorText = minor ? ' · 미성년자 (보호자 서명 포함)' : '';

    function sigRow(participantPng, signDate, guardianName, guardianPng, participantLabel) {
      var row = h('div', { class: 'ps-sig-row' });
      row.appendChild(psSigBox(participantLabel || '참가자 서명', participantPng, signDate));
      if (minor) {
        row.appendChild(psSigBox('보호자 서명', guardianPng, guardianName));
      }
      return row;
    }

    /* 1) 건강 진술서 */
    (function () {
      var d = CONSENTS.health;
      var x = c.health || {};
      var sec = h('section', { class: 'ps-doc ps-doc-health' });
      sec.appendChild(psDocHead('PADI 필수 동의서 · 1/4', 'PADI 건강 진술서 — 참가자의 기록 (기밀 사항)',
        '성명: ' + name + ' · 생년월일: ' + birth + minorText + ' · 서명일: ' + (x.signDate || '-')));
      sec.appendChild(h('p', { class: 'ps-doc-notice', text: d.notice }));
      sec.appendChild(h('h3', { class: 'ps-doc-section', text: '다이버의 건강 내력 질의서' }));
      sec.appendChild(h('p', { class: 'ps-doc-text', text: d.intro }));

      if ((x.yesCount || 0) > 0) {
        sec.appendChild(h('p', { class: 'ps-yes-alert', text: '⚠️ 의사의 진찰/승인이 필요한 항목 ' + x.yesCount + '건 선택됨 — 선택 항목: ' + (x.yesItems || []).join(', ') + '번 · 강사와 반드시 상의하세요' }));
      }

      var table = h('table', { class: 'ps-doc-table ps-health-table' },
        h('thead', {}, h('tr', {}, h('th', { class: 'qn', text: '번호' }), h('th', { text: '질문' }), h('th', { class: 'qn', text: '답변' })))
      );
      var tb = h('tbody');
      (x.answers || []).forEach(function (a) {
        var isYes = a.a === 'YES';
        tb.appendChild(h('tr', {},
          h('td', { class: 'qn', text: String(a.no) }),
          h('td', { text: a.q }),
          h('td', { class: 'c' + (isYes ? ' yes' : ''), text: a.a || '-' })
        ));
      });
      table.appendChild(tb);
      sec.appendChild(table);
      sec.appendChild(h('p', { class: 'ps-doc-text', text: '서약: ' + d.declaration + ' — ' + (x.declarationAgreed ? '동의함' : '미동의') }));
      sec.appendChild(sigRow(x.signaturePng, x.signDate, x.guardianName, x.guardianSignaturePng, '참가자 서명'));
      root.appendChild(sec);
    })();

    /* 2) 안전 수칙 이해 진술서 */
    (function () {
      var d = CONSENTS.safety;
      var x = c.safety || {};
      var sec = h('section', { class: 'ps-doc ps-doc-safety' });
      sec.appendChild(psDocHead('PADI 필수 동의서 · 2/4', 'PADI표준 안전 다이빙 수칙 이해 진술서',
        '성명: ' + name + ' · 생년월일: ' + birth + minorText + ' · 서명일: ' + (x.signDate || '-')));
      sec.appendChild(h('p', { class: 'ps-doc-notice', text: d.notice }));
      sec.appendChild(h('p', { class: 'ps-doc-text', text: '본인, ' + name + '은/는, 다이버로서 다음의 수칙을 지킬 것을 이해합니다. — ' + (x.introAgreed ? '동의함' : '미동의') }));

      var table = h('table', { class: 'ps-doc-table' },
        h('thead', {}, h('tr', {}, h('th', { class: 'qn', text: '번호' }), h('th', { text: '수칙' }), h('th', { class: 'qn', text: '동의' })))
      );
      var tb = h('tbody');
      d.rules.forEach(function (rule, idx) {
        var agreed = !!(x.rules && x.rules[idx]);
        tb.appendChild(h('tr', {},
          h('td', { class: 'qn', text: String(idx + 1) }),
          h('td', { text: rule.replace(/^\d+\.\s*/, '') }),
          h('td', { class: 'c' + (agreed ? '' : ' yes'), text: agreed ? '동의' : '미동의' })
        ));
      });
      table.appendChild(tb);
      sec.appendChild(table);
      sec.appendChild(h('p', { class: 'ps-doc-text', text: '최종 이해 확인: ' + d.final + ' — ' + (x.finalAgreed ? '동의함' : '미동의') }));
      sec.appendChild(sigRow(x.signaturePng, x.signDate, x.guardianName, x.guardianSignaturePng, '참여자 서명'));
      root.appendChild(sec);
    })();

    /* 3) 비-에이전시 고지 및 인정 동의서 */
    (function () {
      var d = CONSENTS.nonAgency;
      var x = c.nonAgency || {};
      var sec = h('section', { class: 'ps-doc ps-doc-nonagency' });
      sec.appendChild(psDocHead('PADI 필수 동의서 · 3/4', '비-에이전시 고지 및 인정 동의서',
        '성명: ' + name + ' (' + r.payload.nameEn + ') · 이메일: ' + r.payload.email + ' · 생년월일: ' + birth + minorText + ' · 서명일: ' + (x.signDate || '-')));
      sec.appendChild(h('h3', { class: 'ps-doc-section', text: '비-에이전시 고지' }));
      var table = h('table', { class: 'ps-doc-table' },
        h('thead', {}, h('tr', {}, h('th', { class: 'qn', text: '번호' }), h('th', { text: '항목' }), h('th', { class: 'qn', text: '동의' })))
      );
      var tb = h('tbody');
      var idx = 0;
      d.part1.concat(d.part2).forEach(function (t) {
        var agreed = !!(x.items && x.items[idx]);
        tb.appendChild(h('tr', {},
          h('td', { class: 'qn', text: String(idx + 1) }),
          h('td', { text: String(t).replace(/\{name\}/g, name) }),
          h('td', { class: 'c' + (agreed ? '' : ' yes'), text: agreed ? '동의' : '미동의' })
        ));
        idx++;
      });
      table.appendChild(tb);
      sec.appendChild(table);
      sec.appendChild(h('p', { class: 'ps-doc-text', text: '이메일: ' + r.payload.email + ' (1단계 입력값 자동 연동)' }));
      sec.appendChild(sigRow(x.signaturePng, x.signDate, x.guardianName, x.guardianSignaturePng, '참가자 서명'));
      root.appendChild(sec);
    })();

    /* 4) 책임 면제와 위험 가정 동의서 */
    (function () {
      var d = CONSENTS.liability;
      var x = c.liability || {};
      var sec = h('section', { class: 'ps-doc ps-doc-liability' });
      sec.appendChild(psDocHead('PADI 필수 동의서 · 4/4', 'PADI책임 면제와 위험 가정 동의서',
        '성명: ' + name + ' · 생년월일: ' + birth + ' · 활동지: 제주 범섬 · 강사: 이명욱' + minorText + ' · 서명일: ' + (x.signDate || '-')));
      var table = h('table', { class: 'ps-doc-table' },
        h('thead', {}, h('tr', {}, h('th', { class: 'qn', text: '번호' }), h('th', { text: '항목' }), h('th', { class: 'qn', text: '동의' })))
      );
      var tb = h('tbody');
      d.items.forEach(function (t, i) {
        var agreed = !!(x.items && x.items[i]);
        var text = String(t).replace(/\{name\}/g, name).replace('[[ACTIVITY]]', (x.extraActivity || ''));
        tb.appendChild(h('tr', {},
          h('td', { class: 'qn', text: String(i + 1) }),
          h('td', { text: text }),
          h('td', { class: 'c' + (agreed ? '' : ' yes'), text: agreed ? '동의' : '미동의' })
        ));
      });
      table.appendChild(tb);
      sec.appendChild(table);
      sec.appendChild(sigRow(x.signaturePng, x.signDate, x.guardianName, x.guardianSignaturePng, '참가자 서명'));
      root.appendChild(sec);
    })();
  }

  function doPrint() {
    if (!state.result) return;
    try { window.print(); } catch (e) { /* ignore */ }
  }

  /* ───────────── JSON download ───────────── */
  function downloadJson() {
    if (!state.result) return;
    var r = state.result;
    var out = {
      form: 'PADI 학생기록파일 + 필수 동의서 4종 (기밀사항)',
      service: 'SCUBAHOLIC JEJU',
      mode: r.mode === 'live' ? 'google-sheet' : 'demo',
      id: r.id,
      timestamp: r.timestamp,
      record: r.payload,
      consents: r.consents || null
    };
    var blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'PADI_학생기록_' + r.id + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  /* ───────────── Reset ───────────── */
  function resetForm() {
    els.form.reset();
    clearAllErrors();
    hideSubmitError();
    state.photo = null;
    state.result = null;
    state.submitting = false;
    state.minor = false;
    state.guardianName = '';
    state.step = 1;
    state.maxStepReached = 1;
    state.completed = { 1: false, 2: false, 3: false, 4: false, 5: false };
    renderPhotoPreview();
    els.emergencyAddress.readOnly = false;
    els.psPhotoImg.removeAttribute('src');
    if (els.psPhotoImg.parentElement) els.psPhotoImg.parentElement.classList.remove('has-img');
    els.psTable.textContent = '';
    if (els.psDocs) els.psDocs.textContent = '';
    els.summaryList.textContent = '';
    if (els.docChecklist) els.docChecklist.textContent = '';
    if (els.resultHealthBanner) els.resultHealthBanner.hidden = true;
    if (els.resultPartial) els.resultPartial.hidden = true;

    /* 서명 패드 초기화 */
    Object.keys(state.pads).forEach(function (k) { state.pads[k].clear(); });
    /* 동의 체크박스·건강 문항 시각 상태 초기화 */
    Array.prototype.forEach.call(document.querySelectorAll('.health-q'), function (li) {
      li.classList.remove('is-answered', 'is-yes', 'is-invalid');
    });
    ['healthWarning', 'healthWarningBottom'].forEach(function (id) {
      var el = $(id); if (el) el.hidden = true;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.guardian-block'), function (b) { b.hidden = true; });
    resetAllNoButton();

    /* 날짜 기본값 */
    ['hDate', 'sDate', 'naDate', 'lbDate'].forEach(function (id) {
      var el = $(id);
      if (el) el.value = todaySeoul();
    });

    setSubmitting(false);
    els.resultView.hidden = true;
    els.form.hidden = false;
    els.demoBanner.hidden = IS_LIVE;
    syncIdentityFills();
    goToStep(1);
    try { $('nameKo').focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }

  /* ═══════════════════════════════════════════════════════════════
     Event wiring
     ═══════════════════════════════════════════════════════════════ */
  function init() {
    els.demoBanner.hidden = IS_LIVE;

    try {
      els.birthDate.max = todaySeoul();
      els.birthDate.min = '1900-01-01';
    } catch (e) { /* ignore */ }

    /* ── STEP 1 기존 입력 이벤트 ── */
    els.form.addEventListener('submit', handleSubmit);

    ['phone', 'emergencyPhone'].forEach(function (id) {
      var input = $(id);
      input.addEventListener('input', function () {
        var before = input.value;
        var after = formatPhone(before);
        if (after !== before) input.value = after;
        if (input.getAttribute('aria-invalid') === 'true' && !validateOne(id)) clearFieldError(id);
      });
    });

    els.sameAsAddress.addEventListener('change', syncEmergencyAddress);
    els.address.addEventListener('input', function () {
      if (els.sameAsAddress.checked) syncEmergencyAddress();
    });

    SIMPLE_INPUTS.forEach(function (id) {
      var input = $(id);
      if (!input) return;
      input.addEventListener('blur', function () {
        if (input.value === '' && input.getAttribute('aria-invalid') !== 'true') return;
        var msg = validateOne(id);
        if (msg) showFieldError(id, msg);
        else clearFieldError(id);
      });
      input.addEventListener('input', function () {
        if (input.getAttribute('aria-invalid') === 'true' && !validateOne(id)) clearFieldError(id);
      });
    });

    ['maritalStatus', 'gender'].forEach(function (name) {
      Array.prototype.forEach.call(document.querySelectorAll('input[name="' + name + '"]'), function (radio) {
        radio.addEventListener('change', function () {
          if (!validateOne(name)) clearFieldError(name);
        });
      });
    });

    els.consent.addEventListener('change', function () {
      if (els.consent.checked) clearFieldError('consent');
    });

    els.photo.addEventListener('change', function () {
      var file = els.photo.files && els.photo.files[0];
      if (file) handlePhotoFile(file);
    });
    els.photoRemove.addEventListener('click', removePhoto);

    ['dragenter', 'dragover'].forEach(function (evt) {
      els.photoDrop.addEventListener(evt, function (e) {
        e.preventDefault();
        els.photoDrop.classList.add('is-drag');
      });
    });
    ['dragleave', 'drop'].forEach(function (evt) {
      els.photoDrop.addEventListener(evt, function (e) {
        e.preventDefault();
        els.photoDrop.classList.remove('is-drag');
      });
    });
    els.photoDrop.addEventListener('drop', function (e) {
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files[0]) handlePhotoFile(files[0]);
    });

    /* 이름·이메일 자동 연동 */
    els.nameKo.addEventListener('input', syncIdentityFills);
    els.email.addEventListener('input', syncIdentityFills);

    /* 생년월일 → 미성년자 보호자 칸 */
    els.birthDate.addEventListener('change', updateMinorState);
    els.birthDate.addEventListener('input', updateMinorState);

    /* 스테퍼 클릭 */
    Array.prototype.forEach.call(document.querySelectorAll('.step-btn'), function (btn) {
      btn.addEventListener('click', function () {
        var n = Number(btn.dataset.goto);
        if (n <= state.maxStepReached) goToStep(n);
      });
    });

    els.nextBtn.addEventListener('click', handleNext);
    els.prevBtn.addEventListener('click', handlePrev);

    /* 동의서 4종 영역 생성 (숨김 상태에서 미리 만들어 둠) */
    buildHealthStep();
    buildSafetyStep();
    buildNonAgencyStep();
    buildLiabilityStep();

    /* 서명 다시 지우기 / 2단계 서명 불러오기 (이벤트 위임) */
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var reuse = t.closest('button[data-reuse-from]');
      if (reuse) {
        var srcKey = reuse.getAttribute('data-reuse-from');
        var src = state.pads[srcKey];
        var card = reuse.closest('.sign-card');
        if (src && src.hasInk && card) {
          var targetKey = card.getAttribute('data-pad');
          var target = state.pads[targetKey];
          if (target) {
            target.load(src.toDataURL(), function () {
              var st = card.querySelector('.pad-state');
              if (st) { st.textContent = '2단계 서명을 불러왔습니다'; st.classList.add('is-signed'); }
            });
          }
        }
        return;
      }
      /* 모두 NO 두 번 확인 */
      if (t.closest('#allNoBtn')) return;
    });

    /* 결과 화면 버튼 */
    els.newRecordBtn.addEventListener('click', resetForm);
    els.printBtn.addEventListener('click', doPrint);
    els.downloadJsonBtn.addEventListener('click', downloadJson);

    /* 초기 상태 */
    ['hDate', 'sDate', 'naDate', 'lbDate'].forEach(function (id) {
      var el = $(id);
      if (el) el.value = todaySeoul();
    });
    syncIdentityFills();
    updateMinorState();
    updateHealthWarning();
    refreshReuseButtons();
    goToStep(1);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
