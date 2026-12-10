/* Phong trien lam ao WebXR GenAct — A-Frame 1.6+ (khong CDN, dung chung cho /vi/ va /en/) */
(function () {
  'use strict';

  const LANG = document.documentElement.dataset.lang === 'en' ? 'en' : 'vi';
  const ROOM = { w: 18.6, d: 23.6, h: 5.2, zMin: -11.0, zMax: 12.6 };

  // Vi tri 12 poster 16:9 (3.2 x 1.8 m, tam cao 1.6 m) xep theo chieu kim dong ho P01 -> P12
  const POSTER_SLOTS = [
    // Tuong trai (x = -9.22, quay +X): P01 - P04
    { x: -9.22, y: 1.6, z: 6.45, ry: 90 },
    { x: -9.22, y: 1.6, z: 2.15, ry: 90 },
    { x: -9.22, y: 1.6, z: -2.15, ry: 90 },
    { x: -9.22, y: 1.6, z: -6.45, ry: 90 },
    // Tuong sau (z = -10.92, quay +Z): P05 - P08
    { x: -6.45, y: 1.6, z: -10.92, ry: 0 },
    { x: -2.15, y: 1.6, z: -10.92, ry: 0 },
    { x: 2.15, y: 1.6, z: -10.92, ry: 0 },
    { x: 6.45, y: 1.6, z: -10.92, ry: 0 },
    // Tuong phai (x = +9.22, quay -X): P09 - P12
    { x: 9.22, y: 1.6, z: -6.45, ry: -90 },
    { x: 9.22, y: 1.6, z: -2.15, ry: -90 },
    { x: 9.22, y: 1.6, z: 2.15, ry: -90 },
    { x: 9.22, y: 1.6, z: 6.45, ry: -90 }
  ];

  // Trang thai kiem thu tu dong
  window.__vrGalleryStatus = {
    lang: LANG,
    totalPosters: 12,
    loadedPosters: 0,
    failedPosters: [],
    boardReady: false,
    ready: false
  };

  // Bien dieu khien chung cho desktop, mobile va Meta Quest
  const inputState = {
    keys: Object.create(null),
    touchMove: { x: 0, z: 0 },
    vrLeftStick: { x: 0, y: 0 },
    vrRightStick: { x: 0, y: 0 },
    pointerDownPos: null,
    wasDrag: false
  };

  let contentData = null;
  let boardCanvasTexture = null;
  const posterTextures = Object.create(null);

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

  // Xuong dong chu tren canvas 2D (ho tro tieng Viet va tieng Anh)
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

  // Tao hoa van san gach terrazzo sang mau cho phong trien lam
  function createFloorTexture(sceneEl) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#E2E9F2';
    ctx.fillRect(0, 0, 512, 512);

    // O gach lon mem mai de ro chieu sau kien truc
    ctx.strokeStyle = '#CBD6E4';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 252);
    ctx.strokeRect(258, 2, 252, 252);
    ctx.strokeRect(2, 258, 252, 252);
    ctx.strokeRect(258, 258, 252, 252);

    // Hat terrazzo nhe nhang co dinh
    const dots = [
      [42, 68, 3.5, '#C0CEE0'], [118, 190, 3, '#CAD6E6'], [210, 92, 3.5, '#E9C4DA'],
      [310, 55, 3, '#BFDCEE'], [435, 140, 3.5, '#EFE2AC'], [85, 340, 3, '#C0CEE0'],
      [190, 445, 3.5, '#BFDCEE'], [345, 310, 3, '#E9C4DA'], [465, 420, 3.5, '#CAD6E6'],
      [280, 470, 2.5, '#C0CEE0'], [155, 125, 2.5, '#EFE2AC'], [395, 215, 2.5, '#C0CEE0']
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

  // Tao bien so POSTER 01..12 + ten sang kien phia tren moi poster
  function createPlaqueTexture(sceneEl, numberText, titleText, accentColor) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 192;
    const ctx = c.getContext('2d');
    const fontFamily = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

    // Nen the trang bo tron + vien nhe
    ctx.clearRect(0, 0, c.width, c.height);
    roundRect(ctx, 10, 14, c.width - 20, c.height - 28, 36);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#DCE6F2';
    ctx.stroke();

    // Pill so POSTER XX
    roundRect(ctx, 32, 40, 276, 112, 24);
    ctx.fillStyle = accentColor || '#1B93C9';
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 44px ' + fontFamily;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(numberText, 32 + 138, 98);

    // Ten sang kien / chu de ben phai
    ctx.fillStyle = '#14233C';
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

  // Tao banner tieu de trien lam phia tren tuong sau (#GENACT · STEAM for ALL)
  function createHallBannerTexture(sceneEl, lang) {
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 280;
    const ctx = c.getContext('2d');
    const fontFamily = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, c.width, c.height);

    // Khung trang nhe
    roundRect(ctx, 20, 16, c.width - 40, c.height - 32, 32);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#DCE7F3';
    ctx.stroke();

    // Dai 3 mau STEAM for ALL phia duoi banner
    ctx.fillStyle = '#D63A80';
    ctx.fillRect(56, c.height - 34, 640, 12);
    ctx.fillStyle = '#1B93C9';
    ctx.fillRect(696, c.height - 34, 656, 12);
    ctx.fillStyle = '#FFE13C';
    ctx.fillRect(1352, c.height - 34, 640, 12);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 84px ' + fontFamily;
    const mainText = '#GENACT  ·  STEAM for ALL';
    ctx.fillStyle = '#1F6FA3';
    ctx.fillText(mainText, c.width / 2, 108);

    ctx.font = '600 40px ' + fontFamily;
    ctx.fillStyle = '#526A85';
    const subText = lang === 'en'
      ? 'Virtual Exhibition · 12 Youth STEM Initiatives & Gender Equality Data'
      : 'Phòng triển lãm ảo · 12 Poster Sáng kiến & Dữ liệu Bình đẳng giới trong STEM';
    ctx.fillText(subText, c.width / 2, 192);

    const tex = new THREE.CanvasTexture(c);
    applySRGB(tex);
    applyMaxAnisotropy(sceneEl, tex);
    return tex;
  }

  // Tao mat sau gian trung bay cua bang cau hoi
  function createBoardBackTexture(sceneEl, lang) {
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 840;
    const ctx = c.getContext('2d');
    const fontFamily = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);

    // Dai mau phia tren
    ctx.fillStyle = '#D63A80';
    ctx.fillRect(0, 0, 440, 26);
    ctx.fillStyle = '#1B93C9';
    ctx.fillRect(440, 0, 420, 26);
    ctx.fillStyle = '#FFE13C';
    ctx.fillRect(860, 0, 340, 26);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 108px ' + fontFamily;
    ctx.fillStyle = '#D63A80';
    ctx.fillText('#GENACT', c.width / 2, 330);

    roundRect(ctx, 350, 420, 500, 86, 43);
    ctx.fillStyle = '#FFE13C';
    ctx.fill();
    ctx.font = '800 44px ' + fontFamily;
    ctx.fillStyle = '#1F6FA3';
    ctx.fillText('STEAM for ALL', c.width / 2, 464);

    ctx.font = '600 34px ' + fontFamily;
    ctx.fillStyle = '#526A85';
    ctx.fillText(
      lang === 'en' ? 'Walk clockwise from POSTER 01 to POSTER 12' : 'Đi theo chiều kim đồng hồ từ POSTER 01 đến POSTER 12',
      c.width / 2,
      588
    );

    const tex = new THREE.CanvasTexture(c);
    applySRGB(tex);
    applyMaxAnisotropy(sceneEl, tex);
    return tex;
  }

  // Ve Bang cau hoi o loi vao (2400x1680 px — chi cau hoi 1a..12b + luat choi, KHONG dap an)
  function createQuestionBoardTexture(sceneEl, data, lang) {
    const c = document.createElement('canvas');
    c.width = 2400;
    c.height = 1720;
    const ctx = c.getContext('2d');
    const fontFamily = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    const b = data.board[lang];

    // Nen trang tinh te
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);

    // Dai nhan dien 3 mau STEAM for ALL
    ctx.fillStyle = '#D63A80';
    ctx.fillRect(0, 0, 920, 24);
    ctx.fillStyle = '#1B93C9';
    ctx.fillRect(920, 0, 840, 24);
    ctx.fillStyle = '#FFE13C';
    ctx.fillRect(1760, 0, 640, 24);

    // Phan dau: Tieu de Game VR · #GENACT
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '800 74px ' + fontFamily;
    ctx.fillStyle = '#1F6FA3';
    ctx.fillText('Game VR · ', 68, 52);
    const wPrefix = ctx.measureText('Game VR · ').width;
    ctx.fillStyle = '#D63A80';
    ctx.fillText('#GENACT', 68 + wPrefix, 52);

    // Pill STEAM for ALL ben phai
    roundRect(ctx, 1890, 56, 442, 66, 33);
    ctx.fillStyle = '#FFE13C';
    ctx.fill();
    ctx.font = '800 32px ' + fontFamily;
    ctx.fillStyle = '#1F6FA3';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('STEAM for ALL · 1a – 12b', 1890 + 221, 90);

    // Hop Luat choi
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    roundRect(ctx, 68, 148, 2264, 134, 22);
    ctx.fillStyle = '#FFFCE6';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#F2D64B';
    ctx.stroke();

    // Vien hong ben trai hop luat choi
    roundRect(ctx, 68, 148, 18, 134, 9);
    ctx.fillStyle = '#D63A80';
    ctx.fill();

    ctx.font = '700 31px ' + fontFamily;
    ctx.fillStyle = '#14233C';
    const ruleText = b.ruleLabel + ' ' + b.rule;
    const ruleLines = wrapLines(ctx, ruleText, 2190);
    ruleLines.slice(0, 3).forEach(function (line, idx) {
      ctx.fillText(line, 112, 168 + idx * 38);
    });

    // Luoi 2 cot cho 21 cau hoi (Cot trai: 11 cau 1a..7a; Cot phai: 10 cau 8a..12b)
    const questions = data.questions || [];
    const col1Count = 11;
    const colW = 1110;
    const gapX = 44;
    const startY = 312;
    const rowH = 120;

    function drawQuestionCard(q, x, y) {
      const isNumQ = /^1[012]/.test(q.id);
      roundRect(ctx, x, y, colW, rowH - 12, 16);
      ctx.fillStyle = isNumQ ? '#FFF7FB' : '#F6FAFE';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = isNumQ ? '#F2BDD6' : '#D3E6F4';
      ctx.stroke();

      // Badge ma cau hoi (1a..12b)
      roundRect(ctx, x + 16, y + 20, 82, 54, 12);
      ctx.fillStyle = isNumQ ? '#D63A80' : '#1B93C9';
      ctx.fill();

      ctx.font = '800 30px ' + fontFamily;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(q.id, x + 16 + 41, y + 48);

      // Noi dung cau hoi (khong co dap an)
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#14233C';
      let fs = 27;
      ctx.font = '600 ' + fs + 'px ' + fontFamily;
      const textMaxW = colW - 134;
      let lines = wrapLines(ctx, q[lang], textMaxW);
      if (lines.length > 3) {
        fs = 24;
        ctx.font = '600 ' + fs + 'px ' + fontFamily;
        lines = wrapLines(ctx, q[lang], textMaxW);
      }
      const lineH = fs + 7;
      const totalH = lines.length * lineH;
      const textY = y + Math.max(12, (rowH - 12 - totalH) / 2);
      lines.slice(0, 3).forEach(function (ln, li) {
        ctx.fillText(ln, x + 116, textY + li * lineH);
      });
    }

    for (let i = 0; i < questions.length; i++) {
      if (i < col1Count) {
        drawQuestionCard(questions[i], 68, startY + i * rowH);
      } else {
        drawQuestionCard(questions[i], 68 + colW + gapX, startY + (i - col1Count) * rowH);
      }
    }

    // Ghi chu tuong tac goc duoi cot phai
    const noteY = startY + 10 * rowH;
    roundRect(ctx, 68 + colW + gapX, noteY, colW, rowH - 12, 16);
    ctx.fillStyle = '#1F6FA3';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 30px ' + fontFamily;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(
      lang === 'en'
        ? 'Point or tap any poster to zoom in · Walk around P01 → P12'
        : 'Trỏ laser hoặc chạm vào bất kỳ poster nào để phóng to · Đi vòng P01 → P12',
      68 + colW + gapX + colW / 2,
      noteY + (rowH - 12) / 2
    );

    // Chan trang nho
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 24px ' + fontFamily;
    ctx.fillStyle = '#6B829A';
    ctx.fillText(
      b.subtitle + '  ·  ' + b.questionsHeading,
      c.width / 2,
      c.height - 34
    );

    const tex = new THREE.CanvasTexture(c);
    applySRGB(tex);
    applyMaxAnisotropy(sceneEl, tex);
    return tex;
  }

  // Ap texture truc tiep len mesh A-Frame sau khi component material da khoi tao xong
  function setPlaneTexture(entityEl, texture, isTransparent) {
    function apply() {
      const mesh = entityEl.getObject3D('mesh');
      if (!mesh) return;
      mesh.material = new THREE.MeshBasicMaterial({
        map: texture,
        side: THREE.FrontSide,
        transparent: Boolean(isTransparent)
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

  // Thanh phan di chuyen va xoay cho Desktop (WASD), Mobile (touch pad) va Meta Quest (2 can analog)
  AFRAME.registerComponent('gallery-rig', {
    schema: {
      moveSpeed: { type: 'number', default: 3.6 },
      turnSpeed: { type: 'number', default: 90 }
    },
    init: function () {
      this.rig = this.el;
      this.cam = this.el.querySelector('[camera]');
      this.forward = new THREE.Vector3();
      this.right = new THREE.Vector3();
      this.up = new THREE.Vector3(0, 1, 0);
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
      // Khong di chuyen khi dang mo modal 2D
      if (document.querySelector('.modal-backdrop.open')) return;

      const dt = Math.min(deltaMs / 1000, 0.05);

      // Xoay muot bang can phai Meta Quest (hoac phim Q/E)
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

      // Tong hop vector di chuyen (WASD + mui ten + touch + can trai Quest)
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

      // Lay huong nhin ngang cua camera trong he toa do the gioi
      this.cam.object3D.getWorldQuaternion(this.quat);
      this.euler.setFromQuaternion(this.quat, 'YXZ');
      const yaw = this.euler.y;

      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);

      // Tien (-Z local) -> (-sinY, -cosY); Phai (+X local) -> (cosY, -sinY)
      const dx = (moveX * cosY + moveZ * sinY) * this.data.moveSpeed * dt;
      const dz = (-moveX * sinY + moveZ * cosY) * this.data.moveSpeed * dt;

      const pos = this.rig.object3D.position;
      const nx = THREE.MathUtils.clamp(pos.x + dx, -ROOM.w / 2 + 1.15, ROOM.w / 2 - 1.15);
      const nz = THREE.MathUtils.clamp(pos.z + dz, ROOM.zMin + 1.25, ROOM.zMax - 0.75);

      pos.x = nx;
      pos.z = nz;
    }
  });

  // Mo / dong bang phong to 3D khi deo kinh VR Meta Quest
  function toggleVRZoom(texture, width, height, id) {
    const viewer = document.getElementById('vrZoomViewer');
    const plane = document.getElementById('vrZoomPlane');
    const frame = document.getElementById('vrZoomFrame');
    if (!viewer || !plane || !frame) return;

    const currentId = viewer.dataset.activeId || '';
    if (viewer.getAttribute('visible') === true && currentId === id) {
      viewer.setAttribute('visible', 'false');
      viewer.dataset.activeId = '';
      return;
    }

    plane.setAttribute('width', width);
    plane.setAttribute('height', height);
    frame.setAttribute('width', width + 0.12);
    frame.setAttribute('height', height + 0.12);
    setPlaneTexture(plane, texture);
    viewer.setAttribute('visible', 'true');
    viewer.dataset.activeId = id;
  }

  function closeVRZoom() {
    const viewer = document.getElementById('vrZoomViewer');
    if (viewer) {
      viewer.setAttribute('visible', 'false');
      viewer.dataset.activeId = '';
    }
  }

  // Mo lightbox 2D tren may tinh / dien thoai
  function openPosterModal(poster) {
    const modal = document.getElementById('posterModal');
    const img = document.getElementById('posterModalImg');
    const badge = document.getElementById('posterModalBadge');
    const title = document.getElementById('posterModalTitle');
    if (!modal || !img) return;

    const imgPath = '../' + (LANG === 'en' ? poster.img_en : poster.img_vi);
    const titleText = LANG === 'en' ? poster.title_en : poster.title_vi;
    img.src = imgPath;
    img.alt = poster.number + ' - ' + titleText;
    badge.textContent = poster.number;
    badge.style.background = poster.accent || '#D63A80';
    title.textContent = titleText;
    modal.classList.add('open');
  }

  function openQuestionsModal() {
    const modal = document.getElementById('questionsModal');
    if (modal) modal.classList.add('open');
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop.open').forEach(function (el) {
      el.classList.remove('open');
    });
  }

  // Xu ly tuong tac khi click chuot / cham tay / bam tia laser Quest
  function handlePosterActivate(sceneEl, poster) {
    if (inputState.wasDrag) return;
    if (sceneEl.is('vr-mode')) {
      const tex = posterTextures[poster.id];
      if (tex) toggleVRZoom(tex, 2.56, 1.44, poster.id);
    } else {
      openPosterModal(poster);
    }
  }

  function handleBoardActivate(sceneEl) {
    if (inputState.wasDrag) return;
    if (sceneEl.is('vr-mode')) {
      if (boardCanvasTexture) toggleVRZoom(boardCanvasTexture, 2.5, 1.79, 'BOARD');
    } else {
      openQuestionsModal();
    }
  }

  // Ho tro tham so URL de chup anh hoac chia se truc tiep (?focus=P05 hoac ?pos=x,y,z&yaw=deg)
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
        // Dung cach mat truoc poster 3.15 m va nhin thang vao tam poster
        const dist = 3.15;
        const px = slot.x + Math.sin(rad) * dist;
        const pz = slot.z + Math.cos(rad) * dist;
        rig.object3D.position.set(px, 0, pz);
        rig.object3D.rotation.set(0, rad, 0);
        return;
      }
    }

    const posStr = params.get('pos');
    if (posStr) {
      const p = posStr.split(',').map(Number);
      if (p.length === 3 && p.every(Number.isFinite)) {
        rig.object3D.position.set(p[0], p[1], p[2]);
      }
    }
    const yawStr = params.get('yaw');
    if (yawStr !== null && Number.isFinite(Number(yawStr))) {
      rig.object3D.rotation.set(0, THREE.MathUtils.degToRad(Number(yawStr)), 0);
    }
  }

  // Cap nhat giao dien HUD va Modal 21 cau hoi tu noi-dung.json
  function hydrateUI(data) {
    const ui = data.ui[LANG];
    const b = data.board[LANG];

    document.title = data.title[LANG];
    const hintEl = document.getElementById('hudHint');
    if (hintEl) hintEl.textContent = ui.enterVrHint;

    const qBtn = document.getElementById('openQuestionsBtn');
    if (qBtn) qBtn.textContent = ui.questionsBtn;

    const closePosterBtn = document.getElementById('closePosterBtn');
    if (closePosterBtn) closePosterBtn.textContent = ui.closeBtn;
    const zoomHint = document.getElementById('posterZoomHint');
    if (zoomHint) zoomHint.textContent = ui.zoomHint;

    const closeQBtn = document.getElementById('closeQuestionsBtn');
    if (closeQBtn) closeQBtn.textContent = ui.closeBtn;

    const qmTitle = document.getElementById('qmTitle');
    const qmSub = document.getElementById('qmSub');
    const qmRule = document.getElementById('qmRule');
    const qmList = document.getElementById('qmList');

    if (qmTitle) qmTitle.textContent = b.heading;
    if (qmSub) qmSub.textContent = b.subtitle + ' · ' + b.questionsHeading;
    if (qmRule) {
      qmRule.innerHTML = '';
      const strong = document.createElement('strong');
      strong.textContent = b.ruleLabel + ' ';
      qmRule.appendChild(strong);
      qmRule.appendChild(document.createTextNode(b.rule));
    }
    if (qmList) {
      qmList.innerHTML = '';
      data.questions.forEach(function (q) {
        const item = document.createElement('div');
        item.className = 'q-item' + (/^1[012]/.test(q.id) ? ' num-q' : '');

        const code = document.createElement('span');
        code.className = 'q-code';
        code.textContent = q.id;

        const txt = document.createElement('span');
        txt.textContent = q[LANG];

        item.appendChild(code);
        item.appendChild(txt);
        qmList.appendChild(item);
      });
    }
  }

  // Dung 12 poster va bang cau hoi vao canh 3D tu noi-dung.json
  function buildGallery(sceneEl, data) {
    // 1. Ap hoa van san terrazzo
    const floorEl = document.getElementById('galleryFloor');
    if (floorEl) {
      const floorTex = createFloorTexture(sceneEl);
      setPlaneTexture(floorEl, floorTex, false);
    }

    // 2. Ap banner tieu de phia tren tuong sau
    const bannerEl = document.getElementById('hallBanner');
    if (bannerEl) {
      setPlaneTexture(bannerEl, createHallBannerTexture(sceneEl, LANG));
    }

    // 3. Dung Bang cau hoi tai loi vao (khong dap an)
    const boardFront = document.getElementById('questionBoardFront');
    const boardBack = document.getElementById('questionBoardBack');
    if (boardFront) {
      boardCanvasTexture = createQuestionBoardTexture(sceneEl, data, LANG);
      setPlaneTexture(boardFront, boardCanvasTexture);
      boardFront.addEventListener('click', function () {
        handleBoardActivate(sceneEl);
      });
      window.__vrGalleryStatus.boardReady = true;
    }
    if (boardBack) {
      setPlaneTexture(boardBack, createBoardBackTexture(sceneEl, LANG));
    }

    // 4. Gan su kien dong bang phong to VR 3D
    const vrZoomPlane = document.getElementById('vrZoomPlane');
    if (vrZoomPlane) {
      vrZoomPlane.addEventListener('click', closeVRZoom);
    }

    // 5. Treo du 12 poster 16:9 (3.2 x 1.8 m, tam cao 1.6 m)
    const container = document.getElementById('postersRoot');
    const loader = new THREE.TextureLoader();

    data.posters.forEach(function (poster, index) {
      const slot = POSTER_SLOTS[index];
      if (!slot || !container) return;

      const group = document.createElement('a-entity');
      group.setAttribute('id', 'slot-' + poster.id);
      group.setAttribute('position', slot.x + ' ' + slot.y + ' ' + slot.z);
      group.setAttribute('rotation', '0 ' + slot.ry + ' 0');

      // Khung trang thanh lich co bong vien nhe
      const frame = document.createElement('a-box');
      frame.setAttribute('width', '3.34');
      frame.setAttribute('height', '1.94');
      frame.setAttribute('depth', '0.04');
      frame.setAttribute('position', '0 0 0');
      frame.setAttribute('material', 'color: #FFFFFF; roughness: 0.9; metalness: 0');
      group.appendChild(frame);

      // Vien mong bao ngoai tao chieu sau (tach han khoi frame de khong Z-fighting)
      const rim = document.createElement('a-plane');
      rim.setAttribute('width', '3.40');
      rim.setAttribute('height', '2.00');
      rim.setAttribute('position', '0 0 -0.026');
      rim.setAttribute('material', 'shader: flat; color: #C0D0E2');
      group.appendChild(rim);

      // Dai mau nhan dien phia tren khung poster
      const topStrip = document.createElement('a-box');
      topStrip.setAttribute('width', '3.34');
      topStrip.setAttribute('height', '0.042');
      topStrip.setAttribute('depth', '0.06');
      topStrip.setAttribute('position', '0 0.985 0.01');
      topStrip.setAttribute('material', 'shader: flat; color: ' + (poster.accent || '#1B93C9'));
      group.appendChild(topStrip);

      // Mat poster 3.2 x 1.8 m (tach 2.5 cm truoc mat khung de 0 Z-fighting tu moi khoang cach)
      const plane = document.createElement('a-plane');
      plane.setAttribute('class', 'interactive poster-plane');
      plane.setAttribute('data-poster-id', poster.id);
      plane.setAttribute('width', '3.2');
      plane.setAttribute('height', '1.8');
      plane.setAttribute('position', '0 0 0.045');
      plane.setAttribute('material', 'shader: flat; color: #FFFFFF');
      plane.addEventListener('click', function () {
        handlePosterActivate(sceneEl, poster);
      });
      group.appendChild(plane);

      // Bien so POSTER 01..12 phia tren poster
      const plaque = document.createElement('a-plane');
      plaque.setAttribute('width', '2.05');
      plaque.setAttribute('height', '0.384');
      plaque.setAttribute('position', '0 1.24 0.03');
      const titleText = LANG === 'en' ? poster.title_en : poster.title_vi;
      group.appendChild(plaque);

      // Diem danh dau vi tri dung xem tren san
      const spot = document.createElement('a-ring');
      spot.setAttribute('position', '0 -1.592 1.65');
      spot.setAttribute('rotation', '-90 0 0');
      spot.setAttribute('radius-inner', '0.16');
      spot.setAttribute('radius-outer', '0.22');
      spot.setAttribute('material', 'shader: flat; color: ' + (poster.accent || '#1B93C9') + '; opacity: 0.65; transparent: true');
      group.appendChild(spot);

      container.appendChild(group);
      setPlaneTexture(plaque, createPlaqueTexture(sceneEl, poster.number, titleText, poster.accent), true);

      // Tai anh poster tu duong dan tuong doi trong noi-dung.json
      const imgUrl = '../' + (LANG === 'en' ? poster.img_en : poster.img_vi);
      loader.load(
        imgUrl,
        function (tex) {
          applySRGB(tex);
          applyMaxAnisotropy(sceneEl, tex);
          posterTextures[poster.id] = tex;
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

  // Gan su kien ban phim, chuot, cam ung va modal
  function bindInputs() {
    window.addEventListener('keydown', function (e) {
      inputState.keys[e.code] = true;
      if (e.code === 'Escape') {
        closeAllModals();
        closeVRZoom();
      }
    });
    window.addEventListener('keyup', function (e) {
      inputState.keys[e.code] = false;
    });
    window.addEventListener('blur', function () {
      inputState.keys = Object.create(null);
      inputState.touchMove.x = 0;
      inputState.touchMove.z = 0;
    });

    // Phan biet keo chuot nhin xung quanh vs click mo phong to poster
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

    // Nut mo bang cau hoi va dong modal
    const openQBtn = document.getElementById('openQuestionsBtn');
    if (openQBtn) openQBtn.addEventListener('click', openQuestionsModal);

    const closePosterBtn = document.getElementById('closePosterBtn');
    if (closePosterBtn) closePosterBtn.addEventListener('click', closeAllModals);

    const closeQBtn = document.getElementById('closeQuestionsBtn');
    if (closeQBtn) closeQBtn.addEventListener('click', closeAllModals);

    document.querySelectorAll('.modal-backdrop').forEach(function (bd) {
      bd.addEventListener('click', function (e) {
        if (e.target === bd) closeAllModals();
      });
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

  // Khoi chay sau khi DOM va A-Frame san sang
  async function boot() {
    bindInputs();
    const sceneEl = document.getElementById('vrScene');
    if (!sceneEl) return;

    const resp = await fetch('../noi-dung.json', { cache: 'no-cache' });
    if (!resp.ok) throw new Error('Cannot load ../noi-dung.json: HTTP ' + resp.status);
    contentData = await resp.json();
    hydrateUI(contentData);

    const initScene = function () {
      buildGallery(sceneEl, contentData);
      applyInitialCameraView();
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
