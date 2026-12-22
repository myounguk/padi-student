/* ═══════════════════════════════════════════════════════════════
   스쿠버홀릭 제주 · PADI 학생기록파일 (기밀사항) — app.js
   - 시트 전송: config.js 의 window.APP_CONFIG.APPS_SCRIPT_URL (비어 있으면 데모 모드)
   - 제출된 개인정보는 localStorage/sessionStorage 등에 저장하지 않습니다.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ───────────── Config ───────────── */
  var CONFIG = (window.APP_CONFIG && typeof window.APP_CONFIG === 'object') ? window.APP_CONFIG : {};
  var APPS_SCRIPT_URL = typeof CONFIG.APPS_SCRIPT_URL === 'string' ? CONFIG.APPS_SCRIPT_URL.trim() : '';
  var IS_LIVE = /^https:\/\/script\.google\.com\//.test(APPS_SCRIPT_URL);

  /* ───────────── Constants ───────────── */
  var MAX_ORIGINAL_BYTES = 10 * 1024 * 1024;   /* 10MB */
  var RESIZE_MAX_SIDE = 1200;
  var RESIZE_QUALITY = 0.85;
  var REQUEST_TIMEOUT_MS = 30000;
  var APP_VERSION = '1.0.0';

  var FIELD_ORDER = [
    'nameKo', 'nameEn', 'email', 'birthDate', 'address', 'phone',
    'maritalStatus', 'gender', 'job', 'referrer',
    'emergencyName', 'relation', 'emergencyPhone', 'emergencyAddress',
    'heightCm', 'weightKg', 'shoeMm', 'photo', 'consent'
  ];

  var FIELD_LABELS = {
    nameKo: '성명 (한글)', nameEn: '영문 성명', email: '이메일', birthDate: '생년월일',
    address: '주소', phone: '연락처', maritalStatus: '결혼여부', gender: '성별',
    job: '직업', referrer: '소개한 사람', emergencyName: '비상연락인 성명', relation: '관계',
    emergencyPhone: '비상 연락처', emergencyAddress: '비상 연락처 주소',
    heightCm: '신장', weightKg: '체중', shoeMm: '신발사이즈', photo: '증명사진', consent: '개인정보 수집·이용 동의'
  };

  var SIMPLE_INPUTS = [
    'nameKo', 'nameEn', 'email', 'birthDate', 'address', 'phone',
    'job', 'referrer', 'emergencyName', 'relation', 'emergencyPhone', 'emergencyAddress',
    'heightCm', 'weightKg', 'shoeMm'
  ];

  /* ───────────── Elements ───────────── */
  function $(id) { return document.getElementById(id); }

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
    consent: $('consent'),
    address: $('address'),
    emergencyAddress: $('emergencyAddress'),
    sameAsAddress: $('sameAsAddress'),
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
    psPhotoNone: $('psPhotoNone')
  };

  /* ───────────── State (메모리 전용 · 저장소 사용 안 함) ───────────── */
  var state = {
    photo: null,        /* { originalName, originalType, originalSize, dataUrl, base64, width, height, bytes } */
    result: null,       /* { mode, id, timestamp, payload } */
    submitting: false
  };

  /* ───────────── Utils ───────────── */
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
    if (/^1[5-8]/.test(d)) { /* 대표번호 15xx, 16xx, 18xx */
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

  /* ───────────── Validators ───────────── */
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
      if (els.sameAsAddress.checked) return ''; /* 본인 주소 검증으로 갈음 */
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

  /* ───────────── Error UI ───────────── */
  var activeErrors = {}; /* 현재 화면에 표시 중인 오류 (실시간으로 갱신) */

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

  /* ───────────── Address sync ('본인 주소와 동일') ───────────── */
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
  function showPhotoError(message) {
    showFieldError('photo', message);
  }

  function clearPhotoError() {
    clearFieldError('photo');
  }

  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('image decode failed'));
      };
      img.src = url;
    });
  }

  function resizeToJpeg(img) {
    var sw = img.naturalWidth || img.width;
    var sh = img.naturalHeight || img.height;
    if (!sw || !sh) throw new Error('invalid image size');
    var scale = Math.min(1, RESIZE_MAX_SIDE / Math.max(sw, sh));
    var w = Math.max(1, Math.round(sw * scale));
    var h = Math.max(1, Math.round(sh * scale));
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';          /* PNG 투명 배경 → 흰색 */
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    var dataUrl = canvas.toDataURL('image/jpeg', RESIZE_QUALITY);
    var base64 = dataUrl.split(',')[1] || '';
    if (!base64) throw new Error('encode failed');
    return { dataUrl: dataUrl, base64: base64, width: w, height: h, bytes: Math.round(base64.length * 3 / 4) };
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

  /* ───────────── Collect & validate ───────────── */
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
        form: 'PADI 학생기록파일 (기밀사항)',
        appVersion: APP_VERSION,
        submittedFrom: location.origin + location.pathname
      }
    };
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

  /* ───────────── Submit ───────────── */
  function setSubmitting(on) {
    state.submitting = on;
    els.submitBtn.disabled = on;
    els.form.setAttribute('aria-busy', on ? 'true' : 'false');
    var spinner = els.submitBtn.querySelector('.btn-spinner');
    if (spinner) spinner.hidden = !on;
    els.submitLabel.textContent = on ? '전송 중…' : '기록 제출하기';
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

    /* CORS 프리플라이트를 피하려고 Content-Type 을 text/plain 으로 보냅니다. */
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
      try {
        return JSON.parse(text);
      } catch (e) {
        throw new Error('서버 응답을 해석할 수 없습니다.');
      }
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

    hideSubmitError();
    clearAllErrors();

    var errors = validateAll();
    var keys = FIELD_ORDER.filter(function (k) { return !!errors[k]; });
    if (keys.length) {
      keys.forEach(function (k) { showFieldError(k, errors[k]); });
      showErrorSummary(errors);
      els.errorSummary.scrollIntoView({ block: 'center', behavior: 'auto' });
      try { els.errorSummary.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      return;
    }

    var payload = collectPayload();
    var now = new Date();

    /* ── 데모(미리보기) 모드 ── */
    if (!IS_LIVE) {
      var p = seoulParts(now);
      state.result = {
        mode: 'demo',
        id: 'DEMO-' + p.year.slice(2) + p.month + p.day + '-' + randomCode(4),
        timestamp: formatDateTimeSeoul(now),
        payload: payload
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
        payload: payload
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

  /* ───────────── Masking (제출 요약 화면용) ───────────── */
  function maskName(v) {
    v = String(v || '').trim();
    if (!v) return '-';
    if (v.length === 1) return '*';
    if (v.length === 2) return v[0] + '*';
    return v[0] + '*'.repeat(Math.min(v.length - 2, 3)) + v[v.length - 1];
  }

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
    var items = [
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
    return items;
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
    /* 증명사진 */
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

  /* ───────────── Result view ───────────── */
  function showResult() {
    var r = state.result;
    if (!r) return;
    var p = r.payload;

    els.form.hidden = true;
    els.demoBanner.hidden = true;
    els.resultView.hidden = false;

    if (r.mode === 'live') {
      els.resultIcon.classList.remove('is-demo');
      els.resultMode.classList.remove('is-demo');
      els.resultMode.textContent = '시트 전송 완료';
      els.resultTitle.textContent = '제출이 완료되었습니다';
      els.resultSub.textContent = '스쿠버홀릭 제주 PADI 학생기록파일이 안전하게 접수되었습니다. 담당 강사가 확인 후 연락드립니다.';
      els.resultNotice.hidden = true;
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
    renderSummary(p);
    renderPrintSheet(r);

    window.scrollTo(0, 0);
    try { els.resultTitle.setAttribute('tabindex', '-1'); els.resultTitle.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }

  /* ───────────── Print sheet ───────────── */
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
      + ' · 수집 항목: 성명, 이메일, 생년월일, 주소, 연락처, 결혼여부, 성별, 직업, 소개한 사람, 비상연락망, 신체 정보, 증명사진';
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
      form: 'PADI 학생기록파일 (기밀사항)',
      service: 'SCUBAHOLIC JEJU',
      mode: r.mode === 'live' ? 'google-sheet' : 'demo',
      id: r.id,
      timestamp: r.timestamp,
      record: r.payload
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

  /* ───────────── Reset (새 기록 작성) ───────────── */
  function resetForm() {
    els.form.reset();
    clearAllErrors();
    hideSubmitError();
    state.photo = null;
    state.result = null;
    renderPhotoPreview();
    els.emergencyAddress.readOnly = false;
    els.psPhotoImg.removeAttribute('src');
    if (els.psPhotoImg.parentElement) els.psPhotoImg.parentElement.classList.remove('has-img');
    els.psTable.textContent = '';
    els.summaryList.textContent = '';
    els.resultView.hidden = true;
    els.form.hidden = false;
    els.demoBanner.hidden = IS_LIVE;
    setSubmitting(false);
    window.scrollTo(0, 0);
    try { $('nameKo').focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }

  /* ───────────── Event wiring ───────────── */
  function init() {
    /* 데모 안내 */
    els.demoBanner.hidden = IS_LIVE;

    /* 생년월일 범위 */
    try {
      els.birthDate.max = todaySeoul();
      els.birthDate.min = '1900-01-01';
    } catch (e) { /* ignore */ }

    /* form submit */
    els.form.addEventListener('submit', handleSubmit);

    /* 전화번호 자동 하이픈 */
    ['phone', 'emergencyPhone'].forEach(function (id) {
      var input = $(id);
      input.addEventListener('input', function () {
        var before = input.value;
        var after = formatPhone(before);
        if (after !== before) input.value = after;
        if (input.getAttribute('aria-invalid') === 'true' && !validateOne(id)) clearFieldError(id);
      });
    });

    /* 주소 동일 동기화 */
    els.sameAsAddress.addEventListener('change', syncEmergencyAddress);
    els.address.addEventListener('input', function () {
      if (els.sameAsAddress.checked) syncEmergencyAddress();
    });

    /* blur/input 실시간 검증 */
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

    /* 라디오 */
    ['maritalStatus', 'gender'].forEach(function (name) {
      document.querySelectorAll('input[name="' + name + '"]').forEach(function (radio) {
        radio.addEventListener('change', function () {
          if (!validateOne(name)) clearFieldError(name);
        });
      });
    });

    /* 동의 체크박스 */
    els.consent.addEventListener('change', function () {
      if (els.consent.checked) clearFieldError('consent');
    });

    /* 증명사진 */
    els.photo.addEventListener('change', function () {
      var file = els.photo.files && els.photo.files[0];
      if (file) handlePhotoFile(file);
    });
    els.photoRemove.addEventListener('click', removePhoto);

    /* 드래그 앤 드롭 (데스크톱) */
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

    /* 결과 화면 버튼 */
    els.newRecordBtn.addEventListener('click', resetForm);
    els.printBtn.addEventListener('click', doPrint);
    els.downloadJsonBtn.addEventListener('click', downloadJson);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
