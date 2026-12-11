/* Phong trien lam ao WebXR Game VR GenAct ban 2 — A-Frame 1.6+ (offline khong CDN, VI + EN) */
(function () {
  'use strict';

  const LANG = document.documentElement.dataset.lang === 'en' ? 'en' : 'vi';
  const ROOM = { w: 18.6, d: 23.6, h: 5.2, zMin: -11.0, zMax: 12.6 };
  const PALETTE = {
    pink: '#D63A80',
    blue: '#1B93C9',
    deepBlue: '#1F6FA3',
    yellow: '#FFE13C',
    orange: '#EE8A3C',
    ink: '#14233C',
    muted: '#4C637D'
  };

  // Vi tri 12 poster 16:9 (3.2 x 1.8 m, tam cao 1.6 m) xep theo chieu kim dong ho P01 -> P12
  const APP_VERSION = 'v7 11/12 08:52';
  const QUESTION_SECONDS = 90;
  function secondsLeft() {
    if (!gameState || !gameState.deadline) return QUESTION_SECONDS;
    return Math.max(0, Math.ceil((gameState.deadline - Date.now()) / 1000));
  }
  const POSTER_SLOTS = [
    // Tuong trai (x = -9.22, quay +X): P01 - P04
    { x: -9.22, y: 1.6, z: 6.45, ry: 90, axis: 'z' },
    { x: -9.22, y: 1.6, z: 2.15, ry: 90, axis: 'z' },
    { x: -9.22, y: 1.6, z: -2.15, ry: 90, axis: 'z' },
    { x: -9.22, y: 1.6, z: -6.45, ry: 90, axis: 'z' },
    // Tuong sau (z = -10.92, quay +Z): P05 - P08
    { x: -6.45, y: 1.6, z: -10.92, ry: 0, axis: 'x' },
    { x: -2.15, y: 1.6, z: -10.92, ry: 0, axis: 'x' },
    { x: 2.15, y: 1.6, z: -10.92, ry: 0, axis: 'x' },
    { x: 6.45, y: 1.6, z: -10.92, ry: 0, axis: 'x' },
    // Tuong phai (x = +9.22, quay -X): P09 - P12
    { x: 9.22, y: 1.6, z: -6.45, ry: -90, axis: 'z' },
    { x: 9.22, y: 1.6, z: -2.15, ry: -90, axis: 'z' },
    { x: 9.22, y: 1.6, z: 2.15, ry: -90, axis: 'z' },
    { x: 9.22, y: 1.6, z: 6.45, ry: -90, axis: 'z' }
  ];

  // Trang thai kiem thu tu dong
  window.__vrGalleryStatus = {
    lang: LANG,
    totalPosters: 12,
    loadedPosters: 0,
    failedPosters: [],
    totalElements: 0,
    loadedElements: 0,
    failedElements: [],
    ready: false
  };

  // Bien dieu khien chung cho desktop, mobile va Meta Quest
  const inputState = {
    keys: Object.create(null),
    touchMove: { x: 0, z: 0 },
    vrLeftStick: { x: 0, y: 0 },
    vrRightStick: { x: 0, y: 0 },
    pointerDownPos: null,
    wasDrag: false,
    lastClickTs: 0
  };

  // Trang thai tro choi tim poster
  const gameState = {
    bag: [],
    current: null,
    status: 'asking', // 'asking' | 'wrong' | 'correct'
    lastPickedPoster: null,
    solvedIds: new Set()
  };

  let contentData = null;
  let sceneRef = null;
  const posterEntries = Object.create(null);
  let vrHudCanvas = null;
  let vrHudTexture = null;
  let audioCtx = null;

  // Ho tro thiet lap color space dung cho Three.js r152+ / A-Frame 1.6+
  function applySRGB(tex) {
    if (!tex) return;
    if ('colorSpace' in tex && THREE.SRGBColorSpace) {
      tex.colorSpace = THREE.SRGBColorSpace;
    } else if ('encoding' in tex && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
  }

  function applyMaxAnisotropy(sceneEl, tex) {
    try {
      if (sceneEl && sceneEl.renderer && sceneEl.renderer.capabilities) {
        tex.anisotropy = Math.min(8, sceneEl.renderer.capabilities.getMaxAnisotropy());
      }
    } catch (_) {
      // Bo qua neu renderer chua san sang
    }
  }

  function createEl(tag, attrs, parent) {
    const el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        el.setAttribute(k, String(attrs[k]));
      });
    }
    if (parent) parent.appendChild(el);
    return el;
  }

  // Am thanh phan hoi nhe bang Web Audio API (khong can tep ngoai)
  function ensureAudio() {
    try {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) audioCtx = new Ctx();
      }
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    } catch (_) {
      // Khong chan luong neu trinh duyet chan autoplay
    }
  }

  function playTone(freq, delay, duration, type, gainVal) {
    if (!audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      const t = audioCtx.currentTime + delay;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(gainVal || 0.16, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.start(t);
      osc.stop(t + duration + 0.04);
    } catch (_) {}
  }

  function playSound(kind) {
    ensureAudio();
    if (kind === 'correct') {
      playTone(587.3, 0, 0.15, 'sine', 0.16);
      playTone(880, 0.11, 0.18, 'sine', 0.16);
      playTone(1174.6, 0.22, 0.28, 'sine', 0.15);
    } else if (kind === 'wrong') {
      playTone(210, 0, 0.22, 'triangle', 0.14);
      playTone(175, 0.12, 0.24, 'triangle', 0.12);
    } else if (kind === 'click') {
      playTone(760, 0, 0.07, 'sine', 0.10);
    }
  }

  function pulseHaptic(cursorEl, strength, ms) {
    try {
      const tc = cursorEl && cursorEl.components && cursorEl.components['tracked-controls'];
      const gp = tc && tc.controller && tc.controller.gamepad;
      const h = gp && gp.hapticActuators && gp.hapticActuators[0];
      if (h && h.pulse) h.pulse(strength, ms);
    } catch (_) {}
  }

  // Ve hinh chu nhat bo goc tren canvas 2D
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Xuong dong chu tren canvas 2D
  function wrapLines(ctx, text, maxWidth) {
    const words = String(text || '').split(/\s+/);
    const lines = [];
    let current = '';
    for (let i = 0; i < words.length; i++) {
      const test = current ? current + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = words[i];
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  // Ap texture truc tiep len mesh A-Frame
  function setPlaneTexture(entityEl, texture, opts) {
    const options = opts || {};
    function apply() {
      const mesh = entityEl.getObject3D('mesh');
      if (!mesh) return;
      mesh.material = new THREE.MeshBasicMaterial({
        map: texture,
        side: options.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
        transparent: Boolean(options.transparent),
        alphaTest: options.alphaTest || 0
      });
      mesh.material.needsUpdate = true;
    }
    if (entityEl.hasLoaded && entityEl.getObject3D('mesh')) {
      apply();
    } else {
      entityEl.addEventListener('loaded', function () {
        if (entityEl.getObject3D('mesh')) apply();
        else entityEl.addEventListener('object3dset', apply, { once: true });
      }, { once: true });
    }
  }

  function refreshAllRaycasters() {
    if (!sceneRef) return;
    [sceneRef].concat(Array.prototype.slice.call(sceneRef.querySelectorAll('[raycaster]'))).forEach(function (el) {
      const rc = el.components && el.components.raycaster;
      if (rc && rc.refreshObjects) rc.refreshObjects();
    });
  }

  // Hoa van san gach terrazzo sang mau co cham mau STEAM for ALL nhe nhang
  function createFloorTexture(sceneEl) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#E7EEF7';
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = '#D2DEEC';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 252);
    ctx.strokeRect(258, 2, 252, 252);
    ctx.strokeRect(2, 258, 252, 252);
    ctx.strokeRect(258, 258, 252, 252);

    const dots = [
      [42, 68, 3.5, '#C4D4E6'], [118, 190, 3.2, '#F0BDD7'], [210, 92, 3.5, '#B7DFF2'],
      [310, 55, 3.2, '#F7E79B'], [435, 140, 3.5, '#F5CBA9'], [85, 340, 3.2, '#B7DFF2'],
      [190, 445, 3.5, '#F0BDD7'], [345, 310, 3.2, '#C4D4E6'], [465, 420, 3.5, '#F7E79B'],
      [280, 470, 2.8, '#F5CBA9'], [155, 125, 2.8, '#C4D4E6'], [395, 215, 2.8, '#B7DFF2']
    ];
    dots.forEach(function (d) {
      ctx.fillStyle = d[3];
      ctx.beginPath();
      ctx.arc(d[0], d[1], d[2], 0, Math.PI * 2);
      ctx.fill();
    });

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 12);
    applySRGB(tex);
    applyMaxAnisotropy(sceneEl, tex);
    return tex;
  }

  // Bien so POSTER 01..12 + ten sang kien phia tren moi poster
  function createPlaqueTexture(sceneEl, numberText, titleText, accentColor) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 192;
    const ctx = c.getContext('2d');
    const fontFamily = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

    ctx.clearRect(0, 0, c.width, c.height);
    roundRect(ctx, 10, 14, c.width - 20, c.height - 28, 36);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#D5E3F2';
    ctx.stroke();

    roundRect(ctx, 32, 40, 276, 112, 24);
    ctx.fillStyle = accentColor || PALETTE.blue;
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 44px ' + fontFamily;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(numberText, 32 + 138, 98);

    ctx.fillStyle = PALETTE.ink;
    ctx.textAlign = 'left';
    let titleSize = 48;
    ctx.font = '800 ' + titleSize + 'px ' + fontFamily;
    const maxW = c.width - 360;
    while (ctx.measureText(titleText).width > maxW && titleSize > 28) {
      titleSize -= 2;
      ctx.font = '800 ' + titleSize + 'px ' + fontFamily;
    }
    ctx.fillText(titleText, 336, 98);

    const tex = new THREE.CanvasTexture(c);
    applySRGB(tex);
    applyMaxAnisotropy(sceneEl, tex);
    return tex;
  }

  // Banner tieu de trien lam phia tren tuong sau (#GENACT · STEAM for ALL)
  function createHallBannerTexture(sceneEl, lang) {
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 280;
    const ctx = c.getContext('2d');
    const fontFamily = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

    ctx.fillStyle = '#F7F9FC';
    ctx.fillRect(0, 0, c.width, c.height);

    roundRect(ctx, 20, 16, c.width - 40, c.height - 32, 34);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#D2E2F2';
    ctx.stroke();

    // Dai 4 mau STEAM for ALL phia duoi banner
    const segW = (c.width - 112) / 4;
    [PALETTE.pink, PALETTE.blue, PALETTE.yellow, PALETTE.orange].forEach(function (col, i) {
      ctx.fillStyle = col;
      ctx.fillRect(56 + i * segW, c.height - 34, segW, 13);
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 84px ' + fontFamily;
    ctx.fillStyle = PALETTE.deepBlue;
    ctx.fillText('#GENACT  ·  STEAM for ALL', c.width / 2, 108);

    ctx.font = '700 38px ' + fontFamily;
    ctx.fillStyle = PALETTE.muted;
    const subText = lang === 'en'
      ? 'Poster Hunt VR · 12 Youth STEM Initiatives & Gender Equality Data'
      : 'Game VR Tìm Poster · 12 Sáng kiến STEM & Dữ liệu Bình đẳng giới';
    ctx.fillText(subText, c.width / 2, 192);

    const tex = new THREE.CanvasTexture(c);
    applySRGB(tex);
    applyMaxAnisotropy(sceneEl, tex);
    return tex;
  }

  // Bang trang tri chao mung & luat choi tren tuong sau lung loi vao (khong co 21 cau)
  function createWelcomeMuralTexture(sceneEl, data, lang) {
    const c = document.createElement('canvas');
    c.width = 1720;
    c.height = 480;
    const ctx = c.getContext('2d');
    const fontFamily = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    const g = data.game[lang];

    ctx.fillStyle = '#F7F9FC';
    ctx.fillRect(0, 0, c.width, c.height);

    roundRect(ctx, 18, 18, c.width - 36, c.height - 36, 36);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#D4E4F2';
    ctx.stroke();

    const segW = (c.width - 96) / 4;
    [PALETTE.pink, PALETTE.blue, PALETTE.yellow, PALETTE.orange].forEach(function (col, i) {
      ctx.fillStyle = col;
      ctx.fillRect(48 + i * segW, 18, segW, 14);
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '800 62px ' + fontFamily;
    ctx.fillStyle = PALETTE.pink;
    ctx.fillText(g.heading + '  ·  ' + g.subtitle, c.width / 2, 62);

    roundRect(ctx, 84, 158, c.width - 168, 240, 24);
    ctx.fillStyle = '#FFFCE8';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#F2D64B';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '700 34px ' + fontFamily;
    ctx.fillStyle = PALETTE.ink;
    const lines = wrapLines(ctx, g.ruleLabel + ' ' + g.rule, c.width - 240);
    lines.slice(0, 4).forEach(function (line, i) {
      ctx.fillText(line, 120, 186 + i * 48);
    });

    const tex = new THREE.CanvasTexture(c);
    applySRGB(tex);
    applyMaxAnisotropy(sceneEl, tex);
    return tex;
  }

  // Ve nut 3D tren HUD camera trong kinh Meta Quest
  function createVRButtonTexture(sceneEl, label, bgColor, textColor, borderColor) {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 132;
    const ctx = c.getContext('2d');
    const fontFamily = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

    ctx.clearRect(0, 0, c.width, c.height);
    roundRect(ctx, 8, 8, c.width - 16, c.height - 16, 56);
    ctx.fillStyle = bgColor;
    ctx.fill();
    if (borderColor) {
      ctx.lineWidth = 6;
      ctx.strokeStyle = borderColor;
      ctx.stroke();
    }

    ctx.font = '800 44px ' + fontFamily;
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, c.width / 2, c.height / 2 + 2);

    const tex = new THREE.CanvasTexture(c);
    applySRGB(tex);
    applyMaxAnisotropy(sceneEl, tex);
    return tex;
  }

  // Cap nhat bang HUD 3D gan camera cho che do kinh VR Meta Quest
  function renderVRCameraHud() {
    if (!contentData || !gameState.current) return;
    const boardEl = document.getElementById('vrHudBoard');
    const btnNew = document.getElementById('vrBtnNewQ');
    const btnNext = document.getElementById('vrBtnNextQ');
    if (!boardEl) return;

    if (!vrHudCanvas) {
      vrHudCanvas = document.createElement('canvas');
      vrHudCanvas.width = 1640;
      vrHudCanvas.height = 460;
      vrHudTexture = new THREE.CanvasTexture(vrHudCanvas);
      applySRGB(vrHudTexture);
      applyMaxAnisotropy(sceneRef, vrHudTexture);
      setPlaneTexture(boardEl, vrHudTexture, { transparent: false });
    }

    const c = vrHudCanvas;
    const ctx = c.getContext('2d');
    const fontFamily = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    const g = contentData.game[LANG];
    const q = gameState.current;
    const isNumQ = /^1[012]/.test(q.id);

    // Nen trang dac de doc ro tuyet doi trong kinh VR
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);

    // Vien ngoai sac net
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#1B93C9';
    ctx.strokeRect(5, 5, c.width - 10, c.height - 10);

    // Dai 4 mau STEAM for ALL phia tren
    const segW = c.width / 4;
    [PALETTE.pink, PALETTE.blue, PALETTE.yellow, PALETTE.orange].forEach(function (col, i) {
      ctx.fillStyle = col;
      ctx.fillRect(i * segW, 0, segW, 18);
    });

    // Badge ma cau hoi
    roundRect(ctx, 36, 36, 176, 60, 30);
    ctx.fillStyle = isNumQ ? PALETTE.pink : PALETTE.blue;
    ctx.fill();
    ctx.font = '800 32px ' + fontFamily;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(g.questionTag + ' ' + q.id, 36 + 88, 67);

    // Huong dan ngan + tien do
    ctx.textAlign = 'left';
    ctx.font = '700 26px ' + fontFamily;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(g.foundLabel + ': ' + gameState.solvedIds.size + '/' + contentData.questions.length + '  ·  ' + g.guide, 232, 67);

    // Noi dung cau hoi chu to, dam, de doc
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = PALETTE.ink;
    let qFont = 44;
    ctx.font = '800 ' + qFont + 'px ' + fontFamily;
    let qLines = wrapLines(ctx, q[LANG], 1240);
    if (qLines.length > 2) {
      qFont = 38;
      ctx.font = '800 ' + qFont + 'px ' + fontFamily;
      qLines = wrapLines(ctx, q[LANG], 1240);
    }
    qLines.slice(0, 3).forEach(function (ln, idx) {
      ctx.fillText(ln, 38, 120 + idx * (qFont + 10));
    });

    // Dong ho dem nguoc 90 giay (duoi nut Doi cau)
    if (gameState.status !== 'correct') {
      const left = secondsLeft();
      roundRect(ctx, 1290, 160, 300, 120, 20);
      ctx.fillStyle = left <= 15 ? '#E5533D' : PALETTE.deepBlue;
      ctx.fill();
      ctx.font = '800 72px ' + fontFamily;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⏱ ' + left + 's', 1440, 222);
      ctx.textAlign = 'left';
    }

    // Dai phan hoi phia duoi HUD
    if (gameState.status === 'timeout') {
      ctx.fillStyle = '#FFF6D6';
      ctx.fillRect(10, 304, c.width - 20, 146);
      ctx.fillStyle = '#EE8A3C';
      ctx.fillRect(10, 304, c.width - 20, 6);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '800 36px ' + fontFamily;
      ctx.fillStyle = '#8A4B00';
      ctx.fillText(g.timeUp || 'Hết giờ!', 38, 324);
      ctx.font = '700 30px ' + fontFamily;
      const tl = wrapLines(ctx, g.answerLabel + ' ' + q['answer_' + LANG], 1180);
      tl.slice(0, 2).forEach(function (ln, idx) { ctx.fillText(ln, 38, 372 + idx * 36); });
    } else if (gameState.status === 'correct') {
      ctx.fillStyle = '#E7F9EF';
      ctx.fillRect(10, 304, c.width - 20, 146);
      ctx.fillStyle = '#18A354';
      ctx.fillRect(10, 304, c.width - 20, 6);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '800 36px ' + fontFamily;
      ctx.fillStyle = '#0E5A30';
      ctx.fillText(g.correctTitle, 38, 324);

      ctx.font = '700 30px ' + fontFamily;
      const ansLines = wrapLines(ctx, g.answerLabel + ' ' + q['answer_' + LANG], 1120);
      ansLines.slice(0, 2).forEach(function (ln, idx) {
        ctx.fillText(ln, 38, 372 + idx * 36);
      });
    } else if (gameState.status === 'wrong') {
      ctx.fillStyle = '#FFF1EC';
      ctx.fillRect(10, 314, c.width - 20, 136);
      ctx.fillStyle = '#E5533D';
      ctx.fillRect(10, 314, c.width - 20, 6);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '800 36px ' + fontFamily;
      ctx.fillStyle = '#8E2313';
      ctx.fillText(g.wrongMsg, 38, 336);

      if (gameState.lastPickedPoster) {
        const p = gameState.lastPickedPoster;
        const pTitle = LANG === 'en' ? p.title_en : p.title_vi;
        ctx.font = '700 28px ' + fontFamily;
        ctx.fillText(g.pickedPrefix + ': ' + p.number + ' · ' + pTitle, 38, 388);
      }
    } else {
      ctx.fillStyle = '#F4F8FD';
      ctx.fillRect(10, 360, c.width - 20, 90);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      let hintPx = 27;
      ctx.font = '700 ' + hintPx + 'px ' + fontFamily;
      while (hintPx > 16 && ctx.measureText(g.vrHint).width > c.width - 76) {
        hintPx -= 1;
        ctx.font = '700 ' + hintPx + 'px ' + fontFamily;
      }
      ctx.fillStyle = PALETTE.deepBlue;
      ctx.fillText(g.vrHint, 38, 405);
    }

    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.font = '600 20px ' + fontFamily;
    ctx.fillStyle = '#9AA6B6';
    ctx.fillText('bản ' + APP_VERSION, c.width - 24, c.height - 14);
    ctx.textAlign = 'left';
    vrHudTexture.needsUpdate = true;

    const hudVisible = document.getElementById('vrCameraHud') && document.getElementById('vrCameraHud').getAttribute('visible') === true;
    if (btnNew) {
      btnNew.classList.toggle('interactive', Boolean(hudVisible));
    }
    if (btnNext) {
      const showNext = gameState.status === 'correct';
      btnNext.setAttribute('visible', showNext ? 'true' : 'false');
      btnNext.classList.toggle('interactive', Boolean(hudVisible && showNext));
    }
    refreshAllRaycasters();
  }

  // Cap nhat giao dien HUD HTML 2D (luon noi o dai tren cao, khong che poster)
  function renderHtmlHud() {
    if (!contentData || !gameState.current) return;
    const g = contentData.game[LANG];
    const q = gameState.current;
    const isNumQ = /^1[012]/.test(q.id);

    const badge = document.getElementById('qBadge');
    const guide = document.getElementById('qGuide');
    const qText = document.getElementById('qText');
    const newBtn = document.getElementById('newQuestionBtn');
    const nextBtn = document.getElementById('nextQuestionBtn');
    const fb = document.getElementById('qFeedback');
    const fbTitle = document.getElementById('qFbTitle');
    const fbDetail = document.getElementById('qFbDetail');
    const progressPill = document.getElementById('progressPill');

    if (badge) {
      badge.textContent = g.questionTag + ' ' + q.id;
      badge.classList.toggle('num-q', isNumQ);
    }
    if (guide) guide.textContent = g.guide;
    if (qText) qText.textContent = q[LANG];
    if (newBtn) newBtn.textContent = '↻ ' + g.newQuestionBtn;
    if (nextBtn) nextBtn.textContent = g.nextQuestionBtn + ' →';
    if (progressPill) {
      progressPill.textContent = g.foundLabel + ': ' + gameState.solvedIds.size + '/' + contentData.questions.length;
    }

    if (fb && fbTitle && fbDetail && nextBtn) {
      fb.classList.remove('show', 'correct', 'wrong');
      if (gameState.status === 'correct') {
        fb.classList.add('show', 'correct');
        fbTitle.textContent = '✓ ' + g.correctTitle;
        fbDetail.textContent = g.answerLabel + ' ' + q['answer_' + LANG];
        nextBtn.style.display = 'inline-flex';
      } else if (gameState.status === 'wrong') {
        fb.classList.add('show', 'wrong');
        fbTitle.textContent = g.wrongMsg;
        if (gameState.lastPickedPoster) {
          const p = gameState.lastPickedPoster;
          const pTitle = LANG === 'en' ? p.title_en : p.title_vi;
          fbDetail.textContent = g.pickedPrefix + ': ' + p.number + ' · ' + pTitle;
        } else {
          fbDetail.textContent = '';
        }
        nextBtn.style.display = 'none';
      } else {
        fbTitle.textContent = '';
        fbDetail.textContent = '';
        nextBtn.style.display = 'none';
      }
    }

    renderVRCameraHud();
  }

  // Xao tron danh sach 21 cau de khong lap lai ngay
  function refillQuestionBag(excludeId) {
    const ids = contentData.questions.map(function (q) { return q.id; });
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = ids[i];
      ids[i] = ids[j];
      ids[j] = tmp;
    }
    if (excludeId && ids.length > 1 && ids[ids.length - 1] === excludeId) {
      const tmp = ids[0];
      ids[0] = ids[ids.length - 1];
      ids[ids.length - 1] = tmp;
    }
    gameState.bag = ids;
  }

  function clearAllPosterHighlights() {
    Object.keys(posterEntries).forEach(function (id) {
      const entry = posterEntries[id];
      if (!entry) return;
      entry.highlightState = 'idle';
      if (entry.glow) entry.glow.setAttribute('visible', 'false');
    });
  }

  function setPosterGlow(posterId, color, stateName) {
    const entry = posterEntries[posterId];
    if (!entry || !entry.glow) return;
    entry.highlightState = stateName;
    entry.glow.setAttribute('material', 'shader: flat; color: ' + color);
    entry.glow.setAttribute('visible', 'true');
  }

  function shakePoster(posterId) {
    const entry = posterEntries[posterId];
    if (!entry || !entry.group) return;
    const obj = entry.group.object3D;
    const axis = entry.slot.axis || 'x';
    const baseVal = axis === 'z' ? entry.slot.z : entry.slot.x;
    const start = performance.now();
    (function step() {
      const elapsed = performance.now() - start;
      if (elapsed < 380) {
        const offset = Math.sin(elapsed * 0.085) * 0.075 * (1 - elapsed / 380);
        if (axis === 'z') obj.position.z = baseVal + offset;
        else obj.position.x = baseVal + offset;
        requestAnimationFrame(step);
      } else {
        if (axis === 'z') obj.position.z = baseVal;
        else obj.position.x = baseVal;
      }
    })();
  }

  function setQuestionById(qId) {
    if (!contentData) return false;
    const found = contentData.questions.find(function (item) {
      return item.id.toLowerCase() === String(qId || '').toLowerCase();
    });
    if (!found) return false;
    gameState.current = found;
    gameState.status = 'asking';
    gameState.deadline = Date.now() + QUESTION_SECONDS * 1000;
    clearTimeout(gameState.timeoutNext);
    gameState.lastPickedPoster = null;
    clearAllPosterHighlights();
    renderHtmlHud();
    return true;
  }

  function pickNextQuestion(playClickSound) {
    if (!contentData || !contentData.questions.length) return;
    const prevId = gameState.current ? gameState.current.id : null;
    if (!gameState.bag.length) refillQuestionBag(prevId);
    let nextId = gameState.bag.pop();
    if (nextId === prevId && gameState.bag.length) {
      gameState.bag.unshift(nextId);
      nextId = gameState.bag.pop();
    }
    setQuestionById(nextId);
    if (playClickSound) playSound('click');
  }

  // Xu ly chon poster (khong phong to — cham la chon dap an!)
  function selectPoster(posterId, cursorEl) {
    if (!contentData || !gameState.current) return null;
    const entry = posterEntries[posterId];
    if (!entry) return null;
    const poster = entry.poster;

    // Neu da tra loi dung cau hien tai, giu nguyen thong bao khen cho toi khi bam Cau tiep theo / Doi cau
    if (gameState.status === 'correct') return 'already-correct';
    if (gameState.status === 'timeout') return 'timeout';

    const isCorrect = poster.id === gameState.current.posterId;
    gameState.lastPickedPoster = poster;

    if (isCorrect) {
      gameState.status = 'correct';
      gameState.solvedIds.add(gameState.current.id);
      // Dung roi: 4 giay sau tu sang cau moi (trong kinh kho bam nut Cau tiep theo)
      const doneId = gameState.current.id;
      clearTimeout(gameState.timeoutNext);
      gameState.timeoutNext = setTimeout(function () {
        if (gameState.status === 'correct' && gameState.current && gameState.current.id === doneId) pickNextQuestion(true);
      }, 4000);
      clearAllPosterHighlights();
      setPosterGlow(poster.id, '#22C55E', 'correct');
      playSound('correct');
      pulseHaptic(cursorEl, 0.55, 90);
      renderHtmlHud();
      return 'correct';
    } else {
      gameState.status = 'wrong';
      setPosterGlow(poster.id, '#EF4444', 'wrong');
      shakePoster(poster.id);
      playSound('wrong');
      pulseHaptic(cursorEl, 0.9, 180);
      renderHtmlHud();
      setTimeout(function () {
        if (posterEntries[poster.id] && posterEntries[poster.id].highlightState === 'wrong') {
          posterEntries[poster.id].highlightState = 'idle';
          posterEntries[poster.id].glow.setAttribute('visible', 'false');
        }
      }, 950);
      return 'wrong';
    }
  }

  // Thanh phan di chuyen va xoay cho Desktop (WASD), Mobile (touch pad) va Meta Quest (2 can analog)
  AFRAME.registerComponent('gallery-rig', {
    schema: {
      moveSpeed: { type: 'number', default: 3.8 },
      turnSpeed: { type: 'number', default: 90 }
    },
    init: function () {
      this.rig = this.el;
      this.cam = this.el.querySelector('[camera]');
      this.quat = new THREE.Quaternion();
      this.euler = new THREE.Euler(0, 0, 0, 'YXZ');

      const leftHand = document.getElementById('leftHand');
      const rightHand = document.getElementById('rightHand');
      if (leftHand) {
        leftHand.addEventListener('thumbstickmoved', function (evt) {
          inputState.vrLeftStick.x = evt.detail.x || 0;
          inputState.vrLeftStick.y = evt.detail.y || 0;
        });
      }
      if (rightHand) {
        rightHand.addEventListener('thumbstickmoved', function (evt) {
          inputState.vrRightStick.x = evt.detail.x || 0;
          inputState.vrRightStick.y = evt.detail.y || 0;
        });
      }
    },
    tick: function (time, deltaMs) {
      if (!deltaMs || !this.cam) return;
      const dt = Math.min(deltaMs / 1000, 0.05);

      let turnAxis = 0;
      if (Math.abs(inputState.vrRightStick.x) > 0.18) {
        turnAxis = inputState.vrRightStick.x;
      } else if (inputState.keys['KeyQ']) {
        turnAxis = -0.7;
      } else if (inputState.keys['KeyE']) {
        turnAxis = 0.7;
      }
      if (turnAxis !== 0) {
        this.rig.object3D.rotation.y -= THREE.MathUtils.degToRad(this.data.turnSpeed * turnAxis * dt);
      }

      let moveX = 0;
      let moveZ = 0;
      if (inputState.keys['KeyW'] || inputState.keys['ArrowUp']) moveZ -= 1;
      if (inputState.keys['KeyS'] || inputState.keys['ArrowDown']) moveZ += 1;
      if (inputState.keys['KeyA'] || inputState.keys['ArrowLeft']) moveX -= 1;
      if (inputState.keys['KeyD'] || inputState.keys['ArrowRight']) moveX += 1;

      if (Math.abs(inputState.touchMove.x) > 0.05 || Math.abs(inputState.touchMove.z) > 0.05) {
        moveX += inputState.touchMove.x;
        moveZ += inputState.touchMove.z;
      }
      if (Math.abs(inputState.vrLeftStick.x) > 0.15) moveX += inputState.vrLeftStick.x;
      if (Math.abs(inputState.vrLeftStick.y) > 0.15) moveZ += inputState.vrLeftStick.y;

      if (moveX === 0 && moveZ === 0) return;

      const len = Math.hypot(moveX, moveZ);
      if (len > 1) {
        moveX /= len;
        moveZ /= len;
      }

      this.cam.object3D.getWorldQuaternion(this.quat);
      this.euler.setFromQuaternion(this.quat, 'YXZ');
      const yaw = this.euler.y;
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);

      const dx = (moveX * cosY + moveZ * sinY) * this.data.moveSpeed * dt;
      const dz = (-moveX * sinY + moveZ * cosY) * this.data.moveSpeed * dt;

      const pos = this.rig.object3D.position;
      pos.x = THREE.MathUtils.clamp(pos.x + dx, -ROOM.w / 2 + 0.6, ROOM.w / 2 - 0.6);
      pos.z = THREE.MathUtils.clamp(pos.z + dz, ROOM.zMin + 0.7, ROOM.zMax - 0.75);
    }
  });

  // ===== TRANG TRI STEM & MAU SAC STEAM FOR ALL (KHONG CHE POSTER, KHONG CHOI, XOAY CHAM) =====
  function createGear3D(parent, x, y, z, radius, teeth, color, durMs, dirSign) {
    const g = createEl('a-entity', {
      position: x + ' ' + y + ' ' + z,
      animation: 'property: rotation; to: 0 0 ' + (360 * dirSign) + '; dur: ' + durMs + '; loop: true; easing: linear'
    }, parent);

    // Vanh ngoai & loi giua cua banh rang
    createEl('a-torus', {
      radius: (radius * 0.78).toFixed(3),
      'radius-tubular': (radius * 0.18).toFixed(3),
      'segments-radial': 10,
      'segments-tubular': 28,
      material: 'color: ' + color + '; roughness: 0.45; metalness: 0.08'
    }, g);

    createEl('a-cylinder', {
      radius: (radius * 0.28).toFixed(3),
      height: (radius * 0.28).toFixed(3),
      rotation: '90 0 0',
      'segments-radial': 16,
      material: 'color: #FFFFFF; roughness: 0.5'
    }, g);

    // 4 nan hoa banh rang
    for (let s = 0; s < 4; s++) {
      createEl('a-box', {
        width: (radius * 1.4).toFixed(3),
        height: (radius * 0.14).toFixed(3),
        depth: (radius * 0.18).toFixed(3),
        rotation: '0 0 ' + (s * 45),
        material: 'color: ' + color + '; roughness: 0.45'
      }, g);
    }

    // Cac rang banh rang xung quanh
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      const deg = (i / teeth) * 360;
      const dist = radius * 1.02;
      createEl('a-box', {
        width: (radius * 0.24).toFixed(3),
        height: (radius * 0.24).toFixed(3),
        depth: (radius * 0.24).toFixed(3),
        position: (Math.cos(a) * dist).toFixed(3) + ' ' + (Math.sin(a) * dist).toFixed(3) + ' 0',
        rotation: '0 0 ' + deg.toFixed(1),
        material: 'color: ' + color + '; roughness: 0.45'
      }, g);
    }
    return g;
  }

  function createHangingAtom(parent, x, y, z, scale, durMs) {
    const holder = createEl('a-entity', { position: x + ' ' + y + ' ' + z }, parent);
    // Day treo len tran (y = 5.2)
    const rodLen = Math.max(0.2, ROOM.h - y - 0.55 * scale);
    createEl('a-cylinder', {
      radius: '0.012',
      height: rodLen.toFixed(2),
      position: '0 ' + (0.55 * scale + rodLen / 2).toFixed(2) + ' 0',
      material: 'shader: flat; color: #C1D3E6'
    }, holder);

    const spin = createEl('a-entity', {
      scale: scale + ' ' + scale + ' ' + scale,
      animation: 'property: rotation; to: 0 360 0; dur: ' + durMs + '; loop: true; easing: linear'
    }, holder);

    // Hat nhan 4 mau STEAM for ALL
    const coreOffsets = [
      [0.09, 0.06, 0.05, PALETTE.pink],
      [-0.09, 0.05, -0.05, PALETTE.blue],
      [0.04, -0.09, -0.06, PALETTE.yellow],
      [-0.05, -0.06, 0.09, PALETTE.orange]
    ];
    coreOffsets.forEach(function (n) {
      createEl('a-sphere', {
        radius: '0.14',
        'segments-width': 16,
        'segments-height': 12,
        position: n[0] + ' ' + n[1] + ' ' + n[2],
        material: 'color: ' + n[3] + '; roughness: 0.35'
      }, spin);
    });

    // 3 quy dao nghieng + electron nho
    const orbits = [
      { rot: '25 0 20', col: PALETTE.blue, eCol: PALETTE.yellow },
      { rot: '-35 55 -20', col: PALETTE.pink, eCol: PALETTE.orange },
      { rot: '55 -40 45', col: PALETTE.orange, eCol: PALETTE.blue }
    ];
    orbits.forEach(function (o) {
      const ring = createEl('a-entity', { rotation: o.rot }, spin);
      createEl('a-torus', {
        radius: '0.88',
        'radius-tubular': '0.024',
        'segments-radial': 8,
        'segments-tubular': 36,
        material: 'color: ' + o.col + '; roughness: 0.4'
      }, ring);
      createEl('a-sphere', {
        radius: '0.075',
        position: '0.88 0 0',
        material: 'color: ' + o.eCol + '; roughness: 0.35'
      }, ring);
      createEl('a-sphere', {
        radius: '0.065',
        position: '-0.88 0 0',
        material: 'color: #FFFFFF; roughness: 0.3'
      }, ring);
    });
  }

  function createHangingPlanet(parent, x, y, z, durMs) {
    const holder = createEl('a-entity', { position: x + ' ' + y + ' ' + z }, parent);
    const rodLen = Math.max(0.2, ROOM.h - y - 0.45);
    createEl('a-cylinder', {
      radius: '0.012',
      height: rodLen.toFixed(2),
      position: '0 ' + (0.45 + rodLen / 2).toFixed(2) + ' 0',
      material: 'shader: flat; color: #C1D3E6'
    }, holder);

    const spin = createEl('a-entity', {
      animation: 'property: rotation; to: 0 360 0; dur: ' + durMs + '; loop: true; easing: linear'
    }, holder);

    // Hanh tinh xanh STEAM for ALL + vanh dai vang cam
    createEl('a-sphere', {
      radius: '0.44',
      'segments-width': 22,
      'segments-height': 16,
      material: 'color: ' + PALETTE.blue + '; roughness: 0.4'
    }, spin);
    createEl('a-torus', {
      radius: '0.78',
      'radius-tubular': '0.055',
      rotation: '72 20 15',
      'segments-radial': 8,
      'segments-tubular': 42,
      material: 'color: ' + PALETTE.yellow + '; roughness: 0.45'
    }, spin);
    createEl('a-torus', {
      radius: '0.94',
      'radius-tubular': '0.025',
      rotation: '72 20 15',
      'segments-radial': 8,
      'segments-tubular': 42,
      material: 'color: ' + PALETTE.orange + '; roughness: 0.45'
    }, spin);
    // Mat trang hong nho quay quanh
    createEl('a-sphere', {
      radius: '0.12',
      position: '1.12 0.22 0.15',
      material: 'color: ' + PALETTE.pink + '; roughness: 0.4'
    }, spin);
  }

  function createHangingGearsMobile(parent, x, y, z) {
    const holder = createEl('a-entity', { position: x + ' ' + y + ' ' + z, rotation: '0 -24 0' }, parent);
    const rodLen = Math.max(0.2, ROOM.h - y - 0.45);
    createEl('a-cylinder', {
      radius: '0.012',
      height: rodLen.toFixed(2),
      position: '0 ' + (0.45 + rodLen / 2).toFixed(2) + ' 0',
      material: 'shader: flat; color: #C1D3E6'
    }, holder);

    createGear3D(holder, -0.34, 0.02, 0, 0.42, 10, PALETTE.orange, 26000, 1);
    createGear3D(holder, 0.34, 0.22, 0.04, 0.30, 8, PALETTE.pink, 20000, -1);
    createGear3D(holder, 0.24, -0.36, -0.04, 0.26, 8, PALETTE.yellow, 18000, -1);
  }

  function createHangingGeoCluster(parent, x, y, z, durMs) {
    const holder = createEl('a-entity', { position: x + ' ' + y + ' ' + z }, parent);
    const rodLen = Math.max(0.2, ROOM.h - y - 0.42);
    createEl('a-cylinder', {
      radius: '0.012',
      height: rodLen.toFixed(2),
      position: '0 ' + (0.42 + rodLen / 2).toFixed(2) + ' 0',
      material: 'shader: flat; color: #C1D3E6'
    }, holder);

    const spin = createEl('a-entity', {
      animation: 'property: rotation; to: 0 360 0; dur: ' + durMs + '; loop: true; easing: linear'
    }, holder);

    // Thanh ngang nhe treo 4 khoi hinh hoc mau STEAM for ALL
    createEl('a-cylinder', {
      radius: '0.016',
      height: '1.9',
      rotation: '0 0 90',
      position: '0 0.28 0',
      material: 'shader: flat; color: #B5C9DE'
    }, spin);
    createEl('a-cylinder', {
      radius: '0.016',
      height: '1.5',
      rotation: '90 0 0',
      position: '0 0.28 0',
      material: 'shader: flat; color: #B5C9DE'
    }, spin);

    createEl('a-octahedron', {
      radius: '0.26',
      position: '-0.86 -0.05 0',
      material: 'color: ' + PALETTE.pink + '; roughness: 0.4',
      animation: 'property: rotation; to: 360 360 0; dur: 22000; loop: true; easing: linear'
    }, spin);
    createEl('a-icosahedron', {
      radius: '0.25',
      position: '0.86 -0.08 0',
      material: 'color: ' + PALETTE.blue + '; roughness: 0.4',
      animation: 'property: rotation; to: -360 360 0; dur: 24000; loop: true; easing: linear'
    }, spin);
    createEl('a-dodecahedron', {
      radius: '0.24',
      position: '0 -0.10 0.68',
      material: 'color: ' + PALETTE.yellow + '; roughness: 0.4',
      animation: 'property: rotation; to: 0 360 360; dur: 26000; loop: true; easing: linear'
    }, spin);
    createEl('a-torus', {
      radius: '0.22',
      'radius-tubular': '0.065',
      position: '0 -0.06 -0.68',
      material: 'color: ' + PALETTE.orange + '; roughness: 0.4',
      animation: 'property: rotation; to: 360 0 360; dur: 25000; loop: true; easing: linear'
    }, spin);
  }

  function createCornerPedestal(parent, x, z, accentColor, shapeType) {
    const g = createEl('a-entity', { position: x + ' 0 ' + z }, parent);
    createEl('a-cylinder', {
      radius: '0.44',
      height: '0.84',
      'segments-radial': 24,
      position: '0 0.42 0',
      material: 'color: #FFFFFF; roughness: 0.85'
    }, g);
    createEl('a-cylinder', {
      radius: '0.46',
      height: '0.08',
      'segments-radial': 24,
      position: '0 0.84 0',
      material: 'color: ' + accentColor + '; roughness: 0.45'
    }, g);
    createEl('a-cylinder', {
      radius: '0.46',
      height: '0.06',
      'segments-radial': 24,
      position: '0 0.03 0',
      material: 'color: #D2DFEC; roughness: 0.85'
    }, g);

    const topper = createEl('a-entity', {
      position: '0 1.32 0',
      animation: 'property: rotation; to: 0 360 0; dur: 24000; loop: true; easing: linear'
    }, g);

    if (shapeType === 'octa') {
      createEl('a-octahedron', {
        radius: '0.26',
        material: 'color: ' + accentColor + '; roughness: 0.35'
      }, topper);
      createEl('a-torus', {
        radius: '0.38',
        'radius-tubular': '0.022',
        rotation: '65 20 0',
        material: 'color: ' + PALETTE.yellow + '; roughness: 0.4'
      }, topper);
    } else if (shapeType === 'rings') {
      createEl('a-torus', {
        radius: '0.32',
        'radius-tubular': '0.035',
        rotation: '25 0 0',
        material: 'color: ' + PALETTE.blue + '; roughness: 0.4'
      }, topper);
      createEl('a-torus', {
        radius: '0.24',
        'radius-tubular': '0.035',
        rotation: '-40 60 0',
        material: 'color: ' + PALETTE.pink + '; roughness: 0.4'
      }, topper);
      createEl('a-sphere', {
        radius: '0.11',
        material: 'color: ' + PALETTE.orange + '; roughness: 0.35'
      }, topper);
    } else if (shapeType === 'gear') {
      createGear3D(topper, 0, 0, 0, 0.28, 8, accentColor, 20000, 1);
    } else {
      createEl('a-dodecahedron', {
        radius: '0.25',
        material: 'color: ' + accentColor + '; roughness: 0.35'
      }, topper);
      createEl('a-torus', {
        radius: '0.36',
        'radius-tubular': '0.02',
        rotation: '75 -30 0',
        material: 'color: ' + PALETTE.blue + '; roughness: 0.4'
      }, topper);
    }
  }

  function buildDecor(sceneEl) {
    const root = document.getElementById('decorRoot');
    if (!root) return;

    // 1. Dai mau 4 sac STEAM for ALL chay tren cao (y = 5.02) va chi mau thap duoi poster (y = 0.48)
    const wallBands = [
      // Tuong sau (z = -10.98)
      { x: 0, z: -10.97, ry: 0, len: 18.4 },
      // Tuong loi vao (z = +12.57)
      { x: 0, z: 12.57, ry: 180, len: 18.4 },
      // Tuong trai (x = -9.27)
      { x: -9.27, z: 0.8, ry: 90, len: 23.4 },
      // Tuong phai (x = +9.27)
      { x: 9.27, z: 0.8, ry: -90, len: 23.4 }
    ];
    const fourColors = [PALETTE.pink, PALETTE.blue, PALETTE.yellow, PALETTE.orange];

    wallBands.forEach(function (wb) {
      const g = createEl('a-entity', {
        position: wb.x + ' 0 ' + wb.z,
        rotation: '0 ' + wb.ry + ' 0'
      }, root);
      const seg = wb.len / 4;

      // Mang mau chan tuong pastel diu ben duoi poster (y = 0.16 .. 0.46)
      createEl('a-plane', {
        width: wb.len.toFixed(2),
        height: '0.32',
        position: '0 0.32 0.004',
        material: 'shader: flat; color: #E8F2FC'
      }, g);

      fourColors.forEach(function (col, idx) {
        const cx = -wb.len / 2 + seg * (idx + 0.5);
        // Dai tren cao
        createEl('a-plane', {
          width: seg.toFixed(2),
          height: '0.16',
          position: cx.toFixed(2) + ' 5.02 0.008',
          material: 'shader: flat; color: ' + col
        }, g);
        // Chi mau mong phia duoi poster (y = 0.49 — duoi han khung poster y = 0.63)
        createEl('a-plane', {
          width: seg.toFixed(2),
          height: '0.055',
          position: cx.toFixed(2) + ' 0.49 0.008',
          material: 'shader: flat; color: ' + col
        }, g);
      });
    });

    // 2. Hoa tiet hinh hoc phang diu nhe o phan tuong cao phia tren bien poster (y = 4.05, khong cham poster)
    const upperWallAccents = [
      // Tuong trai (x = -9.26, ry = 90)
      { x: -9.26, y: 4.08, z: 6.45, ry: 90, kind: 'circle', r: 0.34, col: '#FDE4F0' },
      { x: -9.26, y: 4.18, z: 4.30, ry: 90, kind: 'ring', r: 0.28, col: PALETTE.orange },
      { x: -9.26, y: 4.08, z: 2.15, ry: 90, kind: 'circle', r: 0.34, col: '#E1F3FC' },
      { x: -9.26, y: 4.18, z: 0.00, ry: 90, kind: 'ring', r: 0.28, col: PALETTE.pink },
      { x: -9.26, y: 4.08, z: -2.15, ry: 90, kind: 'circle', r: 0.34, col: '#FFF7CE' },
      { x: -9.26, y: 4.18, z: -4.30, ry: 90, kind: 'ring', r: 0.28, col: PALETTE.blue },
      { x: -9.26, y: 4.08, z: -6.45, ry: 90, kind: 'circle', r: 0.34, col: '#FCEADA' },
      // Tuong phai (x = +9.26, ry = -90)
      { x: 9.26, y: 4.08, z: -6.45, ry: -90, kind: 'circle', r: 0.34, col: '#FDE4F0' },
      { x: 9.26, y: 4.18, z: -4.30, ry: -90, kind: 'ring', r: 0.28, col: PALETTE.blue },
      { x: 9.26, y: 4.08, z: -2.15, ry: -90, kind: 'circle', r: 0.34, col: '#E1F3FC' },
      { x: 9.26, y: 4.18, z: 0.00, ry: -90, kind: 'ring', r: 0.28, col: PALETTE.orange },
      { x: 9.26, y: 4.08, z: 2.15, ry: -90, kind: 'circle', r: 0.34, col: '#FFF7CE' },
      { x: 9.26, y: 4.18, z: 4.30, ry: -90, kind: 'ring', r: 0.28, col: PALETTE.pink },
      { x: 9.26, y: 4.08, z: 6.45, ry: -90, kind: 'circle', r: 0.34, col: '#FCEADA' }
    ];
    upperWallAccents.forEach(function (a) {
      if (a.kind === 'circle') {
        createEl('a-circle', {
          radius: a.r,
          segments: 28,
          position: a.x + ' ' + a.y + ' ' + a.z,
          rotation: '0 ' + a.ry + ' 0',
          material: 'shader: flat; color: ' + a.col
        }, root);
      } else {
        createEl('a-ring', {
          'radius-inner': (a.r * 0.68).toFixed(2),
          'radius-outer': a.r.toFixed(2),
          'segments-theta': 28,
          position: a.x + ' ' + a.y + ' ' + a.z,
          rotation: '0 ' + a.ry + ' 0',
          material: 'shader: flat; color: ' + a.col + '; opacity: 0.55; transparent: true'
        }, root);
      }
    });

    // 3. Vong tron trang tri phang giua san loi di (khong can duong di)
    [5.2, 0.2, -4.8].forEach(function (zPos, idx) {
      const col = fourColors[idx % fourColors.length];
      createEl('a-ring', {
        'radius-inner': '0.92',
        'radius-outer': '1.02',
        'segments-theta': 40,
        rotation: '-90 0 0',
        position: '0 0.008 ' + zPos,
        material: 'shader: flat; color: ' + col + '; opacity: 0.48; transparent: true'
      }, root);
      createEl('a-circle', {
        radius: '0.24',
        segments: 24,
        rotation: '-90 0 0',
        position: '0 0.009 ' + zPos,
        material: 'shader: flat; color: ' + fourColors[(idx + 2) % 4] + '; opacity: 0.45; transparent: true'
      }, root);
    });

    // 4. Gan day du 11 hinh hoa STEM mau (E01..E11.png) vao khoang tuong trong giua poster & goc phong
    // Gom theo tep de moi PNG chi giai ma 1 lan tren GPU (nhe cho kinh Meta Quest)
    const elementPlacements = [
      // Tuong trai (ry = 90)
      { file: 'E01.png', x: -9.24, y: 1.56, z: 10.05, ry: 90, w: 1.17, h: 2.20, halo: '#FDE8F2', haloR: 1.05 },
      { file: 'E02.png', x: -9.24, y: 1.48, z: 4.30, ry: 90, w: 0.72, h: 1.56 },
      { file: 'E03.png', x: -9.24, y: 1.50, z: 0.00, ry: 90, w: 0.66, h: 1.62 },
      { file: 'E08.png', x: -9.24, y: 1.48, z: -4.30, ry: 90, w: 0.69, h: 1.58 },
      { file: 'E05.png', x: -9.24, y: 1.50, z: -9.48, ry: 90, w: 1.24, h: 1.87, halo: '#E3F4FC', haloR: 0.98 },
      // Tuong sau (ry = 0) — giua poster & hai ben banner tren cao
      { file: 'E06.png', x: -4.30, y: 1.40, z: -10.94, ry: 0, w: 0.75, h: 1.30 },
      { file: 'E07.png', x: 0.00, y: 1.66, z: -10.94, ry: 0, w: 0.80, h: 0.79, halo: '#FFF8D4', haloR: 0.48 },
      { file: 'E04.png', x: 4.30, y: 1.48, z: -10.94, ry: 0, w: 0.74, h: 1.57 },
      { file: 'E09.png', x: -6.85, y: 4.08, z: -10.94, ry: 0, w: 1.46, h: 1.48 },
      { file: 'E10.png', x: 6.85, y: 4.08, z: -10.94, ry: 0, w: 1.50, h: 1.48 },
      // Tuong phai (ry = -90)
      { file: 'E11.png', x: 9.24, y: 1.54, z: -9.48, ry: -90, w: 1.52, h: 1.52, halo: '#FEF0E4', haloR: 0.95 },
      { file: 'E06.png', x: 9.24, y: 1.40, z: -4.30, ry: -90, w: 0.75, h: 1.30 },
      { file: 'E07.png', x: 9.24, y: 1.66, z: 0.00, ry: -90, w: 0.80, h: 0.79, halo: '#FFF8D4', haloR: 0.48 },
      { file: 'E02.png', x: 9.24, y: 1.48, z: 4.30, ry: -90, w: 0.72, h: 1.56 },
      { file: 'E04.png', x: 9.24, y: 1.56, z: 10.05, ry: -90, w: 1.04, h: 2.20, halo: '#E3F4FC', haloR: 1.02 },
      // Tuong loi vao phia sau lung (ry = 180)
      { file: 'E09.png', x: -6.15, y: 2.55, z: 12.54, ry: 180, w: 1.75, h: 1.77 },
      { file: 'E11.png', x: 6.15, y: 2.55, z: 12.54, ry: 180, w: 1.75, h: 1.75 }
    ];

    window.__vrGalleryStatus.totalElements = elementPlacements.length;
    const loader = new THREE.TextureLoader();
    const planesByFile = Object.create(null);

    elementPlacements.forEach(function (item) {
      if (item.halo) {
        const hx = item.ry === 90 ? item.x - 0.015 : (item.ry === -90 ? item.x + 0.015 : item.x);
        const hz = item.ry === 0 ? item.z - 0.015 : (item.ry === 180 ? item.z + 0.015 : item.z);
        createEl('a-circle', {
          radius: item.haloR,
          segments: 32,
          position: hx.toFixed(3) + ' ' + item.y.toFixed(2) + ' ' + hz.toFixed(3),
          rotation: '0 ' + item.ry + ' 0',
          material: 'shader: flat; color: ' + item.halo
        }, root);
      }

      const plane = createEl('a-plane', {
        width: item.w.toFixed(2),
        height: item.h.toFixed(2),
        position: item.x.toFixed(3) + ' ' + item.y.toFixed(2) + ' ' + item.z.toFixed(3),
        rotation: '0 ' + item.ry + ' 0',
        material: 'shader: flat; transparent: true; opacity: 0'
      }, root);

      if (!planesByFile[item.file]) planesByFile[item.file] = [];
      planesByFile[item.file].push(plane);
    });

    Object.keys(planesByFile).forEach(function (file) {
      const planes = planesByFile[file];
      function loadElement(attempt) {
        loader.load(
          '../element/' + file,
          function (tex) {
            applySRGB(tex);
            applyMaxAnisotropy(sceneEl, tex);
            planes.forEach(function (pl) {
              setPlaneTexture(pl, tex, { transparent: true, alphaTest: 0.04 });
              window.__vrGalleryStatus.loadedElements += 1;
            });
          },
          undefined,
          function () {
            if (attempt < 2) {
              setTimeout(function () { loadElement(attempt + 1); }, 250);
            } else {
              planes.forEach(function () {
                window.__vrGalleryStatus.failedElements.push(file);
              });
            }
          }
        );
      }
      loadElement(0);
    });

    // 5. Cum treo tran 3D STEM xoay cham (y = 4.18 .. 4.48 m — cao han tam mat, khong che banner hay poster)
    createHangingAtom(root, 0, 4.24, 3.8, 0.88, 30000);
    createHangingPlanet(root, -3.7, 4.18, -2.5, 34000);
    createHangingGearsMobile(root, 3.7, 4.18, -2.5);
    createHangingGeoCluster(root, 0, 4.52, -4.8, 32000);
    createHangingAtom(root, -4.9, 4.28, 5.4, 0.58, 36000);
    createHangingAtom(root, 4.9, 4.28, 5.4, 0.58, 38000);

    // 6. 2 be hinh hoc nho gon o 2 goc loi vao (khong che goc poster tuong sau)
    createCornerPedestal(root, -8.3, 11.4, PALETTE.orange, 'gear');
    createCornerPedestal(root, 8.3, 11.4, PALETTE.pink, 'octa');
  }

  // Dung 12 poster va cac thanh phan canh 3D tu noi-dung.json
  function buildGallery(sceneEl, data) {
    // 1. Ap hoa van san terrazzo
    const floorEl = document.getElementById('galleryFloor');
    if (floorEl) {
      setPlaneTexture(floorEl, createFloorTexture(sceneEl), { transparent: false });
    }

    // 2. Banner tieu de tuong sau & mural luat choi tuong loi vao
    const bannerEl = document.getElementById('hallBanner');
    if (bannerEl) {
      setPlaneTexture(bannerEl, createHallBannerTexture(sceneEl, LANG));
    }
    const welcomeEl = document.getElementById('welcomeMural');
    if (welcomeEl) {
      setPlaneTexture(welcomeEl, createWelcomeMuralTexture(sceneEl, data, LANG));
    }

    // 3. Trang tri STEM & mau sac STEAM for ALL
    buildDecor(sceneEl);

    // 4. Gan texture va su kien cho 2 nut 3D tren HUD camera kinh Quest
    const g = data.game[LANG];
    const vrBtnNew = document.getElementById('vrBtnNewQ');
    const vrBtnNext = document.getElementById('vrBtnNextQ');
    if (vrBtnNew) {
      setPlaneTexture(
        vrBtnNew,
        createVRButtonTexture(sceneEl, '↻ ' + g.newQuestionBtn, '#EEF6FD', PALETTE.deepBlue, PALETTE.blue),
        { transparent: true }
      );
      vrBtnNew.addEventListener('click', function () {
        pickNextQuestion(true);
      });
    }
    if (vrBtnNext) {
      setPlaneTexture(
        vrBtnNext,
        createVRButtonTexture(sceneEl, g.nextQuestionBtn + ' →', PALETTE.pink, '#FFFFFF', null),
        { transparent: true }
      );
      vrBtnNext.addEventListener('click', function () {
        pickNextQuestion(true);
      });
    }

    // 5. Treo du 12 poster 16:9 (3.2 x 1.8 m, tam cao 1.6 m) — KHONG phong to, cham = chon dap an
    const container = document.getElementById('postersRoot');
    const loader = new THREE.TextureLoader();

    data.posters.forEach(function (poster, index) {
      const slot = POSTER_SLOTS[index];
      if (!slot || !container) return;

      const group = createEl('a-entity', {
        id: 'slot-' + poster.id,
        position: slot.x + ' ' + slot.y + ' ' + slot.z,
        rotation: '0 ' + slot.ry + ' 0'
      }, container);

      // Vien sang phan hoi (hover xanh, dung xanh la, sai do cam)
      const glow = createEl('a-plane', {
        width: '3.56',
        height: '2.16',
        position: '0 0 -0.022',
        visible: 'false',
        material: 'shader: flat; color: #1B93C9'
      }, group);

      // Khung trang thanh lich
      createEl('a-box', {
        width: '3.34',
        height: '1.94',
        depth: '0.04',
        position: '0 0 0',
        material: 'color: #FFFFFF; roughness: 0.9; metalness: 0'
      }, group);

      // Vien mong tao chieu sau (khong Z-fighting)
      createEl('a-plane', {
        width: '3.40',
        height: '2.00',
        position: '0 0 -0.026',
        material: 'shader: flat; color: #C2D2E4'
      }, group);

      // Dai mau nhan dien phia tren khung poster
      createEl('a-box', {
        width: '3.34',
        height: '0.044',
        depth: '0.06',
        position: '0 0.985 0.01',
        material: 'shader: flat; color: ' + (poster.accent || PALETTE.blue)
      }, group);

      // Mat poster 3.2 x 1.8 m — cham/click/laser = chon dap an
      const plane = createEl('a-plane', {
        class: 'interactive poster-plane',
        'data-poster-id': poster.id,
        width: '3.2',
        height: '1.8',
        position: '0 0 0.045',
        material: 'shader: flat; color: #FFFFFF'
      }, group);

      plane.addEventListener('mouseenter', function () {
        const entry = posterEntries[poster.id];
        if (entry && entry.highlightState === 'idle') {
          setPosterGlow(poster.id, '#1B93C9', 'hover');
        }
      });
      plane.addEventListener('mouseleave', function () {
        const entry = posterEntries[poster.id];
        if (entry && entry.highlightState === 'hover') {
          entry.highlightState = 'idle';
          entry.glow.setAttribute('visible', 'false');
        }
      });
      plane.addEventListener('click', function (evt) {
        if (inputState.wasDrag) return;
        const now = performance.now();
        if (now - inputState.lastClickTs < 240) return;
        inputState.lastClickTs = now;
        const cursorEl = evt && evt.detail && evt.detail.cursorEl;
        // Trong kinh co tay cam: co da duoc doc thang (chon theo huong tia), bo qua click cua laser
        const xrS = sceneEl.renderer && sceneEl.renderer.xr && sceneEl.renderer.xr.getSession && sceneEl.renderer.xr.getSession();
        if (xrS && xrS.inputSources && xrS.inputSources.length) return;
        if (false && sceneEl.is('vr-mode') && window.__vrTeleport) {
          const m = plane.getObject3D('mesh');
          const cam = document.getElementById('mainCamera');
          if (m && cam) {
            const wp = new THREE.Vector3();
            const n = new THREE.Vector3();
            const cp = new THREE.Vector3();
            m.getWorldPosition(wp);
            m.getWorldDirection(n);
            cam.object3D.getWorldPosition(cp);
            const far = Math.hypot(wp.x - cp.x, wp.z - cp.z) > 2.6;
            if (far) {
              window.__vrTeleport.teleportTo(wp.x + n.x * 1.5, wp.z + n.z * 1.5);
              playSound('click');
              pulseHaptic(cursorEl, 0.4, 40);
              return;
            }
          }
        }
        selectPoster(poster.id, cursorEl);
      });

      // Bien so POSTER 01..12 phia tren poster
      const plaque = createEl('a-plane', {
        width: '2.05',
        height: '0.384',
        position: '0 1.24 0.03'
      }, group);
      const titleText = LANG === 'en' ? poster.title_en : poster.title_vi;
      setPlaneTexture(plaque, createPlaqueTexture(sceneEl, poster.number, titleText, poster.accent), { transparent: true });

      // Diem danh dau vi tri dung doc tren san
      createEl('a-ring', {
        position: '0 -1.592 1.65',
        rotation: '-90 0 0',
        'radius-inner': '0.16',
        'radius-outer': '0.22',
        material: 'shader: flat; color: ' + (poster.accent || PALETTE.blue) + '; opacity: 0.65; transparent: true'
      }, group);

      posterEntries[poster.id] = {
        poster: poster,
        slot: slot,
        group: group,
        plane: plane,
        glow: glow,
        highlightState: 'idle'
      };

      // Tai anh poster goc (khong doi anh poster)
      const imgUrl = '../' + (LANG === 'en' ? poster.img_en : poster.img_vi);
      loader.load(
        imgUrl,
        function (tex) {
          applySRGB(tex);
          applyMaxAnisotropy(sceneEl, tex);
          setPlaneTexture(plane, tex);
          window.__vrGalleryStatus.loadedPosters += 1;
          if (window.__vrGalleryStatus.loadedPosters === data.posters.length) {
            window.__vrGalleryStatus.ready = true;
          }
        },
        undefined,
        function () {
          window.__vrGalleryStatus.failedPosters.push(poster.id);
        }
      );
    });
  }

  // Dat vi tri camera qua URL (?focus=P05 hoac ?pos=x,y,z&yaw=deg&pitch=deg) hoac ham JS
  function setCameraPose(x, y, z, yawDeg, pitchDeg) {
    const rig = document.getElementById('rig');
    const cam = document.getElementById('mainCamera');
    if (!rig) return;
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      rig.object3D.position.set(x, y, z);
    }
    if (Number.isFinite(yawDeg)) {
      rig.object3D.rotation.set(0, THREE.MathUtils.degToRad(yawDeg), 0);
    }
    if (Number.isFinite(pitchDeg) && cam && cam.components && cam.components['look-controls']) {
      cam.components['look-controls'].pitchObject.rotation.x = THREE.MathUtils.degToRad(pitchDeg);
    }
  }

  function applyInitialCameraView() {
    const params = new URLSearchParams(window.location.search);
    const rig = document.getElementById('rig');
    if (!rig) return;

    const focus = params.get('focus');
    if (focus) {
      const idx = parseInt(focus.replace(/^P/i, ''), 10) - 1;
      if (idx >= 0 && idx < POSTER_SLOTS.length) {
        const slot = POSTER_SLOTS[idx];
        const rad = THREE.MathUtils.degToRad(slot.ry);
        const dist = 3.2;
        const px = slot.x + Math.sin(rad) * dist;
        const pz = slot.z + Math.cos(rad) * dist;
        setCameraPose(px, 0, pz, slot.ry, 0);
        return;
      }
    }

    const posStr = params.get('pos');
    const yawStr = params.get('yaw');
    const pitchStr = params.get('pitch');
    let px = NaN, py = NaN, pz = NaN;
    if (posStr) {
      const p = posStr.split(',').map(Number);
      if (p.length === 3 && p.every(Number.isFinite)) {
        px = p[0]; py = p[1]; pz = p[2];
      }
    }
    const yaw = yawStr !== null && yawStr !== '' ? Number(yawStr) : NaN;
    const pitch = pitchStr !== null && pitchStr !== '' ? Number(pitchStr) : NaN;
    setCameraPose(px, py, pz, yaw, pitch);
  }

  // Cap nhat chu tinh tren giao dien theo ngon ngu
  function hydrateStaticText(data) {
    const g = data.game[LANG];
    document.title = data.title[LANG];
    const hintEl = document.getElementById('hudHint');
    if (hintEl) hintEl.textContent = g.desktopHint + ' · ' + APP_VERSION;
  }

  // Gan su kien ban phim, chuot, cam ung, nut tro choi va chuyen che do VR
  function bindInputs(sceneEl) {
    window.addEventListener('keydown', function (e) {
      inputState.keys[e.code] = true;
    });
    window.addEventListener('keyup', function (e) {
      inputState.keys[e.code] = false;
    });
    window.addEventListener('blur', function () {
      inputState.keys = Object.create(null);
      inputState.touchMove.x = 0;
      inputState.touchMove.z = 0;
    });

    // Phan biet keo chuot nhin xung quanh vs bam chon poster
    window.addEventListener('pointerdown', function (e) {
      inputState.pointerDownPos = { x: e.clientX, y: e.clientY };
      inputState.wasDrag = false;
    });
    window.addEventListener('pointermove', function (e) {
      if (!inputState.pointerDownPos) return;
      const d = Math.hypot(e.clientX - inputState.pointerDownPos.x, e.clientY - inputState.pointerDownPos.y);
      if (d > 8) inputState.wasDrag = true;
    });
    window.addEventListener('pointerup', function () {
      inputState.pointerDownPos = null;
      setTimeout(function () {
        inputState.wasDrag = false;
      }, 60);
    });

    // Raycast truc tiep khi click chuot / cham man hinh cam ung (khong can re chuot truoc)
    const directRaycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    window.addEventListener('click', function (e) {
      if (inputState.wasDrag || sceneEl.is('vr-mode')) return;
      if (!sceneEl.canvas || e.target !== sceneEl.canvas) return;
      const now = performance.now();
      if (now - inputState.lastClickTs < 240) return;

      const cam = sceneEl.camera;
      if (!cam) return;
      const rect = sceneEl.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      directRaycaster.setFromCamera(pointerNdc, cam);

      const meshes = [];
      Object.keys(posterEntries).forEach(function (id) {
        const entry = posterEntries[id];
        const mesh = entry && entry.plane && entry.plane.getObject3D('mesh');
        if (mesh) {
          mesh.userData.__posterId = id;
          meshes.push(mesh);
        }
      });
      const hits = directRaycaster.intersectObjects(meshes, false);
      if (hits.length > 0 && hits[0].distance <= 28) {
        const pid = hits[0].object.userData.__posterId;
        if (pid) {
          inputState.lastClickTs = now;
          selectPoster(pid, null);
        }
      }
    });

    const newBtn = document.getElementById('newQuestionBtn');
    if (newBtn) {
      newBtn.addEventListener('click', function () {
        pickNextQuestion(true);
      });
    }
    const nextBtn = document.getElementById('nextQuestionBtn');
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        pickNextQuestion(true);
      });
    }

    // Hien HUD 3D gan camera khi deo kinh Meta Quest, an khi thoat VR
    const vrHud = document.getElementById('vrCameraHud');
    const setVrHudVisible = function (show) {
      if (!vrHud) return;
      vrHud.setAttribute('visible', show ? 'true' : 'false');
      renderVRCameraHud();
    };
    sceneEl.addEventListener('enter-vr', function () {
      setVrHudVisible(true);
    });
    sceneEl.addEventListener('exit-vr', function () {
      const preview = new URLSearchParams(window.location.search).get('vrhud') === '1';
      setVrHudVisible(preview);
    });

    // Nut di chuyen cam ung tren dien thoai
    document.querySelectorAll('[data-move]').forEach(function (btn) {
      const dir = btn.dataset.move;
      const start = function (e) {
        e.preventDefault();
        if (dir === 'fwd') inputState.touchMove.z = -1;
        if (dir === 'back') inputState.touchMove.z = 1;
        if (dir === 'left') inputState.touchMove.x = -1;
        if (dir === 'right') inputState.touchMove.x = 1;
      };
      const stop = function (e) {
        e.preventDefault();
        inputState.touchMove.x = 0;
        inputState.touchMove.z = 0;
      };
      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', stop);
      btn.addEventListener('pointercancel', stop);
      btn.addEventListener('pointerleave', stop);
    });
  }

  // Cong giao tiep kiem thu tu dong
  window.__vrGame = {
    getState: function () {
      return {
        lang: LANG,
        question: gameState.current,
        status: gameState.status,
        solvedCount: gameState.solvedIds.size,
        totalQuestions: contentData ? contentData.questions.length : 0,
        lastPicked: gameState.lastPickedPoster ? gameState.lastPickedPoster.id : null
      };
    },
    getQuestions: function () {
      return contentData ? contentData.questions : [];
    },
    setQuestion: setQuestionById,
    newQuestion: function () { pickNextQuestion(false); },
    nextQuestion: function () { pickNextQuestion(false); },
    selectPoster: function (posterId) { return selectPoster(posterId, null); },
    setCamera: setCameraPose
  };

  // ===== Tay cam kieu banner: nut A (hoac X) dich chuyen toi vong tron cam tren san,
  // co de chon poster, giu B (hoac Y) 2 giay de dat lai cho nguoi sau =====
  function setupTeleport(sceneEl) {
    const floor = document.getElementById('galleryFloor');
    if (floor) floor.classList.add('san-tele');
    const rig = document.getElementById('rig');
    const cam = document.getElementById('mainCamera');
    const hands = { right: document.getElementById('rightHand'), left: document.getElementById('leftHand') };
    const START = rig ? rig.object3D.position.clone() : null;
    const START_YAW = rig ? rig.object3D.rotation.y : 0;
    Object.keys(hands).forEach(function (k) {
      const h = hands[k];
      if (h) h.setAttribute('raycaster', 'objects: .interactive, .san-tele; far: 24');
    });
    const ring = document.createElement('a-entity');
    ring.setAttribute('geometry', 'primitive: ring; radiusInner: 0.24; radiusOuter: 0.36; segmentsTheta: 48');
    ring.setAttribute('material', 'shader: flat; color: #EE8A3C; side: double; transparent: true; opacity: 0.95');
    ring.setAttribute('rotation', '-90 0 0');
    ring.setAttribute('visible', 'false');
    sceneEl.appendChild(ring);
    const target = { ok: false, x: 0, z: 0 };

    function clampXZ(p) {
      return {
        x: THREE.MathUtils.clamp(p.x, -ROOM.w / 2 + 0.6, ROOM.w / 2 - 0.6),
        z: THREE.MathUtils.clamp(p.z, ROOM.zMin + 0.7, ROOM.zMax - 0.75)
      };
    }
    function floorHit(hand) {
      if (!hand || !hand.components || !hand.components.raycaster) return null;
      const tc = hand.components['tracked-controls'];
      if (!tc || !tc.controller) return null;
      const hit = hand.components.raycaster.intersections[0];
      if (hit && hit.object && hit.object.el && hit.object.el.classList.contains('san-tele')) return hit.point;
      return null;
    }
    if (!AFRAME.components['vong-dich-chuyen']) {
      AFRAME.registerComponent('vong-dich-chuyen', {
        tick: function (t) {
          const p = floorHit(hands.right) || floorHit(hands.left);
          if (p) {
            const c = clampXZ(p);
            target.ok = true; target.x = c.x; target.z = c.z;
            ring.object3D.position.set(c.x, 0.03, c.z);
            const s = 1 + Math.sin(t / 180) * 0.06;
            ring.object3D.scale.set(s, s, s);
            ring.object3D.visible = true;
          } else {
            target.ok = false;
            ring.object3D.visible = false;
          }
        }
      });
    }
    ring.setAttribute('vong-dich-chuyen', '');

    // Tro tia thang vao poster + bam A: dich chuyen toi dung truoc poster (cach ~1,4 m)
    function posterSpot(hand) {
      if (!hand || !hand.components || !hand.components.raycaster) return null;
      const hit = hand.components.raycaster.intersections[0];
      if (!hit || !hit.object || !hit.object.el || !hit.object.el.classList.contains('poster-plane')) return null;
      const wp = new THREE.Vector3();
      const n = new THREE.Vector3();
      hit.object.getWorldPosition(wp);
      hit.object.getWorldDirection(n);
      return { x: wp.x + n.x * 1.4, z: wp.z + n.z * 1.4 };
    }
    function teleport(hand) {
      const p = floorHit(hand) || posterSpot(hand);
      if (!p || !rig || !cam) return;
      const c = clampXZ(p);
      const w = new THREE.Vector3();
      cam.object3D.getWorldPosition(w);
      rig.object3D.position.x += c.x - w.x;
      rig.object3D.position.z += c.z - w.z;
      playSound('click');
      pulseHaptic(hand, 0.4, 40);
    }
    function resetForNext(hand) {
      if (rig && START) {
        rig.object3D.position.copy(START);
        rig.object3D.rotation.set(0, START_YAW, 0);
      }
      pickNextQuestion(true);
      pulseHaptic(hand, 1, 300);
    }
    // Doc THANG tay cam qua WebXR (xr-standard: truc 2/3 = can gat, nut 4 = A/X, nut 5 = B/Y)
    // de chay tren moi kinh (Quest, Pico...) ke ca khi su kien cua A-Frame khong ban ra
    function nearestPosterAhead() {
      if (!cam) return null;
      const cp = new THREE.Vector3();
      const fw = new THREE.Vector3();
      cam.object3D.getWorldPosition(cp);
      cam.object3D.getWorldDirection(fw);
      fw.multiplyScalar(-1); fw.y = 0; fw.normalize();
      let best = null;
      let bestScore = Infinity;
      document.querySelectorAll('.poster-plane').forEach(function (el) {
        const m = el.getObject3D('mesh');
        if (!m) return;
        const wp = new THREE.Vector3();
        const n = new THREE.Vector3();
        m.getWorldPosition(wp);
        m.getWorldDirection(n);
        const to = new THREE.Vector3(wp.x - cp.x, 0, wp.z - cp.z);
        const dist = to.length();
        if (dist < 2.2) return; // dang dung truoc poster nay roi
        to.normalize();
        const dot = to.dot(fw);
        if (dot < 0.3) return;
        const score = dist * (2 - dot);
        if (score < bestScore) { bestScore = score; best = { x: wp.x + n.x * 1.4, z: wp.z + n.z * 1.4 }; }
      });
      return best;
    }
    function jump(hand) {
      const p = floorHit(hand) || posterSpot(hand) || nearestPosterAhead();
      if (!p || !rig || !cam) return;
      const c = clampXZ(p);
      const w = new THREE.Vector3();
      cam.object3D.getWorldPosition(w);
      rig.object3D.position.x += c.x - w.x;
      rig.object3D.position.z += c.z - w.z;
      playSound('click');
      pulseHaptic(hand, 0.4, 40);
    }
    // Chon poster theo HUONG TIA (khong can trung khit): poster co tam gan tia nhat trong 28 do;
    // khong co thi poster giua tam nhin. Dung cho B va co, ca hai tay.
    function pickWithB(hand) {
      let ro = null;
      let rd = null;
      const rc = hand && hand.components && hand.components.raycaster;
      if (rc && rc.raycaster && rc.raycaster.ray) {
        ro = rc.raycaster.ray.origin.clone();
        rd = rc.raycaster.ray.direction.clone().normalize();
      }
      if (!rd && cam) {
        ro = new THREE.Vector3(); rd = new THREE.Vector3();
        cam.object3D.getWorldPosition(ro); cam.object3D.getWorldDirection(rd); rd.multiplyScalar(-1);
      }
      if (!rd) return;
      let el = null;
      let bestAng = THREE.MathUtils.degToRad(28);
      document.querySelectorAll('.poster-plane').forEach(function (p) {
        const m = p.getObject3D('mesh');
        if (!m) return;
        const wp = new THREE.Vector3();
        m.getWorldPosition(wp);
        const to = wp.sub(ro).normalize();
        const ang = to.angleTo(rd);
        if (ang < bestAng) { bestAng = ang; el = p; }
      });
      if (!el && cam) {
        const cp = new THREE.Vector3();
        const fw = new THREE.Vector3();
        cam.object3D.getWorldPosition(cp);
        cam.object3D.getWorldDirection(fw);
        fw.multiplyScalar(-1); fw.y = 0; fw.normalize();
        let best = 0.5;
        document.querySelectorAll('.poster-plane').forEach(function (p) {
          const m = p.getObject3D('mesh');
          if (!m) return;
          const wp = new THREE.Vector3();
          m.getWorldPosition(wp);
          const to = new THREE.Vector3(wp.x - cp.x, 0, wp.z - cp.z).normalize();
          const dot = to.dot(fw);
          if (dot > best) { best = dot; el = p; }
        });
      }
      if (!el) return;
      const id = el.getAttribute('data-poster-id');
      if (id) selectPoster(id, hand);
    }
    const padState = { left: { a: false, b: false, bAt: 0, bDone: false }, right: { a: false, b: false, bAt: 0, bDone: false } };
    if (!AFRAME.components['doc-tay-cam']) {
      AFRAME.registerComponent('doc-tay-cam', {
        tick: function () {
          const xr = sceneEl.renderer && sceneEl.renderer.xr;
          const session = xr && xr.getSession && xr.getSession();
          if (!session || !session.inputSources) return;
          let gotLeft = false;
          let gotRight = false;
          for (let i = 0; i < session.inputSources.length; i++) {
            const src = session.inputSources[i];
            const gp = src.gamepad;
            if (!gp) continue;
            const side = src.handedness === 'left' ? 'left' : 'right';
            const st = padState[side];
            const ax = gp.axes.length >= 4 ? gp.axes[2] : (gp.axes[0] || 0);
            const ay = gp.axes.length >= 4 ? gp.axes[3] : (gp.axes[1] || 0);
            if (side === 'left') { inputState.vrLeftStick.x = ax; inputState.vrLeftStick.y = ay; gotLeft = true; }
            else { inputState.vrRightStick.x = ax; inputState.vrRightStick.y = ay; gotRight = true; }
            const handEl = hands[side];
            const aDown = !!(gp.buttons[4] && gp.buttons[4].pressed);
            if (aDown && !st.a) jump(handEl);
            st.a = aDown;
            const bDown = !!(gp.buttons[5] && gp.buttons[5].pressed);
            const now = Date.now();
            // Co (nut 0) o ca hai tay = chon poster theo huong tia
            const tDown = !!(gp.buttons[0] && gp.buttons[0].pressed);
            if (tDown && !st.t) pickWithB(handEl);
            st.t = tDown;
            if (side === 'right') {
              // B: bam 1 lan = chon poster ngay
              if (bDown && !st.b) pickWithB(handEl);
            } else {
              // Y (tay trai): bam nhanh = doi cau, giu 2 giay = dat lai
              if (bDown && !st.b) { st.bAt = now; st.bDone = false; }
              if (bDown && st.b && !st.bDone && now - st.bAt >= 2000) { st.bDone = true; resetForNext(handEl); }
              if (!bDown && st.b && !st.bDone && now - st.bAt < 2000) { pickNextQuestion(true); pulseHaptic(handEl, 0.4, 40); }
            }
            st.b = bDown;
          }
          // Chi co 1 tay cam: can gat cua tay do vua di vua xoay -> dung lam di chuyen
          // Can gat PHAI cung di duoc (keo len/xuong = di toi/lui) khi can trai khong dung
          if (gotRight && (!gotLeft || (Math.abs(inputState.vrLeftStick.x) < 0.15 && Math.abs(inputState.vrLeftStick.y) < 0.15))) {
            inputState.vrLeftStick.y = Math.abs(inputState.vrRightStick.y) > 0.3 ? inputState.vrRightStick.y : 0;
            inputState.vrLeftStick.x = 0;
          }
        }
      });
    }
    sceneEl.setAttribute('doc-tay-cam', '');
    window.__vrTeleport = { teleportTo: function (x, z) {
      const c = clampXZ({ x: x, z: z }); const w = new THREE.Vector3(); cam.object3D.getWorldPosition(w);
      rig.object3D.position.x += c.x - w.x; rig.object3D.position.z += c.z - w.z; }, reset: function () { resetForNext(null); } };
  }

  // ===== Dem nguoc 90 giay moi cau: het gio thi hien dap an, 6 giay sau sang cau moi =====
  function startQuestionTimer() {
    let lastShown = -1;
    setInterval(function () {
      if (!gameState.current) return;
      const left = secondsLeft();
      let el = document.getElementById('qTimer');
      if (!el) {
        const badge = document.getElementById('qBadge');
        if (badge && badge.parentNode) {
          el = document.createElement('span');
          el.id = 'qTimer';
          el.style.cssText = 'margin-left:8px;padding:2px 10px;border-radius:999px;color:#fff;font-weight:800;font-size:15px;white-space:nowrap';
          badge.parentNode.insertBefore(el, badge.nextSibling);
        }
      }
      if (el) {
        el.textContent = gameState.status === 'correct' ? '✓' : '⏱ ' + left + 's';
        el.style.background = gameState.status === 'correct' ? '#18A354' : (left <= 15 ? '#E5533D' : '#1F6FA3');
      }
      if (gameState.status !== 'correct' && gameState.status !== 'timeout' && left <= 0) {
        gameState.status = 'timeout';
        clearAllPosterHighlights();
        if (posterEntries[gameState.current.posterId]) setPosterGlow(gameState.current.posterId, '#EE8A3C', 'correct');
        playSound('wrong');
        renderHtmlHud();
        clearTimeout(gameState.timeoutNext);
        gameState.timeoutNext = setTimeout(function () { if (gameState.status === 'timeout') pickNextQuestion(true); }, 6000);
      }
      if (left !== lastShown && gameState.status !== 'correct') {
        lastShown = left;
        renderVRCameraHud();
      }
    }, 250);
  }

  // Khoi chay sau khi DOM va A-Frame san sang
  async function boot() {
    const sceneEl = document.getElementById('vrScene');
    if (!sceneEl) return;
    sceneRef = sceneEl;
    bindInputs(sceneEl);

    const resp = await fetch('../noi-dung.json', { cache: 'no-cache' });
    if (!resp.ok) throw new Error('Cannot load ../noi-dung.json: HTTP ' + resp.status);
    contentData = await resp.json();
    hydrateStaticText(contentData);

    const initScene = function () {
      buildGallery(sceneEl, contentData);
      applyInitialCameraView();
      setupTeleport(sceneEl);
      startQuestionTimer();

      const params = new URLSearchParams(window.location.search);
      const qParam = params.get('q');
      if (qParam && setQuestionById(qParam)) {
        // Da mo dung cau hoi yeu cau
      } else {
        pickNextQuestion(false);
      }

      if (params.get('vrhud') === '1') {
        const vrHud = document.getElementById('vrCameraHud');
        if (vrHud) {
          vrHud.setAttribute('visible', 'true');
          renderVRCameraHud();
        }
      }
    };

    if (sceneEl.hasLoaded) {
      initScene();
    } else {
      sceneEl.addEventListener('loaded', initScene, { once: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
