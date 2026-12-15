(() => {
  'use strict';

  const DAY = 86_400_000;
  const today = new Date();
  const START = Date.UTC(today.getFullYear(), today.getMonth() - 11, 1);
  const END = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const FIRST_WEEKDAY = (new Date(START).getUTCDay() + 6) % 7;
  const DAY_COUNT = (END - START) / DAY + 1;
  const WEEK_COUNT = Math.ceil((DAY_COUNT + FIRST_WEEKDAY) / 7);
  const FIRST_MONDAY = START - FIRST_WEEKDAY * DAY;
  const dateLabel = new Intl.DateTimeFormat('en', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC'
  });
  const rangeLabel = new Intl.DateTimeFormat('en', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
  });
  const monthLabel = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
  const numberLabel = new Intl.NumberFormat('en');

  function pad(n) { return String(n).padStart(2, '0'); }
  function dayKeyLocalFromUTC(time) {
    // Chart grid is UTC-dated; map to local YYYY-MM-DD used by BookVault depth tracker.
    const d = new Date(time);
    const local = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    return `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`;
  }

  function loadDepthMap() {
    try {
      const raw = localStorage.getItem('bookvault_depth_sessions');
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  // Map BookVault open-time (ms) → visual "count" for the reference 3D bars.
  // 1 minute ≈ 1000 units so heights feel like the original token chart.
  function makeDemoDays() {
    const depthMap = loadDepthMap();
    return Array.from({ length: DAY_COUNT }, (_, index) => {
      const time = START + index * DAY;
      const week = Math.floor((index + FIRST_WEEKDAY) / 7);
      const row = (index + FIRST_WEEKDAY) % 7;
      const key = dayKeyLocalFromUTC(time);
      const ms = depthMap[key]?.ms || 0;
      const minutes = Math.round(ms / 60000);
      const count = minutes * 1000;
      return { time, week, row, count, minutes, opens: depthMap[key]?.opens || 0 };
    });
  }

  function levelFor(count, maximum) {
    return count > 0 ? Math.min(4, Math.ceil(count / maximum * 4)) : 0;
  }

  function tokenText(count) {
    const minutes = Math.round(count / 1000);
    return `${numberLabel.format(minutes)} 分钟`;
  }

  const days = makeDemoDays();
  const months = days.filter(day => new Date(day.time).getUTCDate() === 1);
  let runningTotal = 0;
  const weeks = Array.from({ length: WEEK_COUNT }, (_, index) => {
    const monday = index * 7 - FIRST_WEEKDAY;
    const first = Math.max(0, monday);
    const last = Math.min(DAY_COUNT - 1, monday + 6);
    const count = days.slice(first, last + 1).reduce((sum, day) => sum + day.count, 0);
    runningTotal += count;
    return { count, total: runningTotal };
  });
  const chart = document.querySelector('.chart');
  const sceneHost = chart.querySelector('.scene');
  const chartAxis = chart.querySelector('.chart-axis');
  const monthLabels = chart.querySelector('.month-labels');
  const tooltip = chart.querySelector('.tooltip');
  const tooltipMeta = tooltip.querySelector('.tooltip-meta');
  const tooltipDate = tooltip.querySelector('.tooltip-date');
  const tooltipAutomation = tooltip.querySelector('.tooltip-automation');
  const tooltipValue = tooltip.querySelector('.tooltip-value');
  const status = chart.querySelector('.chart-details');
  const notice = chart.querySelector('.chart-notice');
  const header = document.querySelector('.page-header');
  header.querySelector('.chart-period').textContent = rangeLabel.formatRange(START, END);
  const footer = document.querySelector('.chart-footer');
  const cameraButtons = [...footer.querySelectorAll('[data-camera]')];
  const buttons = [...document.querySelectorAll('button[data-view]')];
  const theme = getComputedStyle(chart);
  const palette = Array.from({ length: 5 }, (_, index) => theme.getPropertyValue(`--level-${index}`).trim());

  let view = 'daily';
  let sceneView;
  let selected = -1;
  let pinned = false;

  function addMonthLabel(day) {
    const label = document.createElement('span');
    label.textContent = monthLabel.format(day.time);
    monthLabels.append(label);
    return label;
  }

  function setSelection(index, announce = false) {
    if (index !== selected) {
      selected = index;
      sceneView?.highlight(index);
    }

    if (selected < 0) {
      tooltip.dataset.open = 'false';
      status.textContent = '';
      return;
    }

    const day = view === 'daily' ? days[selected] : null;
    const cumulative = view === 'cumulative';
    const date = day ? dateLabel.format(day.time) : '';
    const count = day ? day.count : weeks[selected][cumulative ? 'total' : 'count'];
    const automation = day && day.opens ? `打开 ${day.opens} 次` : '';
    const value = tokenText(count) + (cumulative ? ' 累计' : '');
    tooltipMeta.hidden = !day;
    tooltipDate.textContent = date;
    tooltipAutomation.textContent = automation;
    tooltipValue.textContent = value;
    if (announce) status.textContent = [date, automation, value].filter(Boolean).join(', ');
    positionTooltip();
  }

  function positionTooltip() {
    if (selected < 0) return;
    const { x, y } = sceneView.anchor(selected);
    const frame = chart.getBoundingClientRect();
    if (x < 0 || x > frame.width || y < 0 || y > frame.height) {
      tooltip.dataset.open = 'false';
      return;
    }

    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    const left = Math.max(5, Math.min(x - width / 2, frame.width - width - 5));
    const above = y >= height + 14;
    const top = Math.max(5, Math.min(above ? y - height - 10 : y + 12, frame.height - height - 5));
    tooltip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    tooltip.style.setProperty('--arrow-left', `${Math.max(12, Math.min(x - left, width - 12))}px`);
    tooltip.dataset.side = above ? 'above' : 'below';
    tooltip.dataset.open = 'true';
  }

  function clearSelection() {
    pinned = false;
    setSelection(-1);
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      if (view === button.dataset.view) return;
      clearSelection();
      view = button.dataset.view;
      chart.setAttribute('aria-label', `${button.textContent} 使用深度`);
      for (const option of buttons) option.setAttribute('aria-pressed', String(option === button));
      sceneView?.updateView();
    });
  }

  for (const button of cameraButtons) {
    button.addEventListener('click', () => sceneView.setCamera(button.dataset.camera === '3d'));
  }

  sceneHost.addEventListener('pointermove', event => {
    if (!sceneView || event.pointerType === 'touch' || event.buttons || pinned) return;
    const index = sceneView.pick(event);
    if (index !== selected) setSelection(index);
  });

  sceneHost.addEventListener('pointerleave', () => {
    if (!pinned) setSelection(-1);
  });

  sceneHost.addEventListener('click', event => {
    const index = sceneView?.pick(event) ?? -1;
    if (index < 0 || (pinned && selected === index)) {
      clearSelection();
      return;
    }
    pinned = true;
    setSelection(index, true);
  });

  document.addEventListener('pointerdown', event => {
    if (pinned && !chart.contains(event.target)) clearSelection();
  });

  chart.addEventListener('focus', () => {
    if (sceneView && chart.matches(':focus-visible') && selected < 0) setSelection(0, true);
  });

  chart.addEventListener('blur', () => {
    if (!pinned) setSelection(-1);
  });

  chart.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      clearSelection();
      return;
    }
    if (!sceneView || event.ctrlKey || event.metaKey || event.altKey) return;

    if (event.key === '+' || event.key === '=' || event.key === '-') {
      event.preventDefault();
      sceneView.zoomBy(event.key === '-' ? 1 / 1.2 : 1.2);
      return;
    }

    const daily = view === 'daily';
    const step = daily ? 7 : 1;
    const last = (daily ? days.length : weeks.length) - 1;
    const offsets = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -step, ArrowRight: step };
    const offset = offsets[event.key];
    if (!offset) return;
    event.preventDefault();
    pinned = true;
    const index = selected < 0 ? 0 : Math.max(0, Math.min(last, selected + offset));
    setSelection(index, true);
  });

  function makeScene(THREE, OrbitControls) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const canvas = renderer.domElement;
    sceneHost.prepend(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-30, 30, 11, -11, .1, 180);
    const perspective = new THREE.PerspectiveCamera();
    let viewCamera = camera;
    const target = new THREE.Vector3(0, 1, 0);
    const direction = new THREE.Vector3(0, 1, .000001).normalize();
    const cameraDistance = 72;
    camera.position.copy(target).addScaledVector(direction, cameraDistance);
    camera.lookAt(target);
    camera.updateMatrixWorld();

    const colors = palette.map(value => new THREE.Color(value));
    const highlightColor = new THREE.Color(0xd6b6ff);
    const instance = new THREE.Object3D();
    const bars = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ roughness: .86 }),
      days.length
    );
    bars.castShadow = true;

    const width = .81;
    const rowSpacing = 1;
    const points = [];
    const fills = [];
    let barDepth;
    let axisDepth;
    let highlighted = -1;

    function updateBars() {
      const daily = view === 'daily';
      const cumulative = view === 'cumulative';
      const values = daily ? days.map(day => day.count) : weeks.map(week => cumulative ? week.total : week.count);
      const maximum = Math.max(1, ...values);
      barDepth = daily ? width * rowSpacing : 2.6;
      axisDepth = daily ? 3.9 * rowSpacing : barDepth / 2 + .6;
      points.length = 0;
      fills.length = 0;

      for (const [index, count] of values.entries()) {
        const x = (daily ? days[index].week : index) - (WEEK_COUNT - 1) / 2;
        const z = daily ? (days[index].row - 3) * rowSpacing : 0;
        const share = count / maximum;
        const height = .13 + 4.6 * share;
        const color = colors[levelFor(count, maximum)];
        instance.position.set(x, height / 2 + .025, z);
        instance.scale.set(width, height, barDepth);
        instance.updateMatrix();
        bars.setMatrixAt(index, instance.matrix);
        bars.setColorAt(index, color);
        points.push(new THREE.Vector3(x, height + .025, z));
        fills.push(color);
      }

      highlighted = -1;
      bars.count = values.length;
      bars.instanceMatrix.needsUpdate = true;
      bars.instanceColor.needsUpdate = true;
      bars.computeBoundingSphere();
      renderer.shadowMap.needsUpdate = true;
    }

    updateBars();
    scene.add(bars);

    scene.add(new THREE.HemisphereLight(0xffffff, 0xb3a3d1, 1.12));
    const key = new THREE.DirectionalLight(0xfffafb, 2.28);
    key.position.set(-14, 25, 10);
    key.castShadow = true;
    key.shadow.bias = -.0004;
    key.shadow.normalBias = .025;
    key.shadow.mapSize.set(2048, 1024);
    Object.assign(key.shadow.camera, { left: -31, right: 31, top: 16, bottom: -16, near: 1, far: 75 });
    scene.add(key);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(94, 46), new THREE.ShadowMaterial({ opacity: 0 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const monthMarkers = months.map(day => ({
      week: day.week,
      element: addMonthLabel(day)
    }));
    const sample = new THREE.Vector3();
    const axisPoint = new THREE.Vector3();
    const projectedTarget = new THREE.Vector3();
    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const limits = new THREE.Box3();
    let sceneWidth = 0;
    let sceneHeight = 0;
    let topPadding = 0;
    let bottomPadding = 0;

    function projectedBounds() {
      limits.makeEmpty();
      for (const point of points) {
        sample.copy(point).applyMatrix4(camera.matrixWorldInverse);
        limits.expandByPoint(sample);
        sample.set(point.x, 0, point.z).applyMatrix4(camera.matrixWorldInverse);
        limits.expandByPoint(sample);
      }
      return limits;
    }

    const initialBounds = projectedBounds();
    const initialSize = initialBounds.getSize(new THREE.Vector3());
    const center = initialBounds.getCenter(new THREE.Vector3());
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    target.addScaledVector(right, center.x).addScaledVector(up, center.y + .35);
    camera.position.copy(target).addScaledVector(direction, cameraDistance);

    const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
    const controls = new OrbitControls(camera, canvas);
    controls.target.copy(target);
    controls.enablePan = false;
    controls.zoomToCursor = true;
    controls.minZoom = .65;
    controls.maxZoom = 3.5;
    controls.enableDamping = !motionPreference.matches;
    controls.dampingFactor = .2;
    controls.rotateSpeed = .38;
    controls.minPolarAngle = 0;
    controls.maxPolarAngle = Math.PI / 2 - .12;
    controls.update();

    let cameraMotion;
    let openingTimer;
    let frame = 0;

    let press;
    let dragged = false;
    canvas.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch' && !event.isPrimary) {
        dragged = true;
        clearSelection();
        return;
      }
      if (!event.isPrimary || event.button !== 0) return;
      press = { id: event.pointerId, x: event.clientX, y: event.clientY };
      dragged = false;
    });
    canvas.addEventListener('pointermove', event => {
      if (dragged || press?.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 4) return;
      dragged = true;
      clearSelection();
      canvas.setAttribute('data-dragging', '');
    });
    canvas.addEventListener('lostpointercapture', event => {
      if (press?.id !== event.pointerId) return;
      press = undefined;
      canvas.removeAttribute('data-dragging');
    });
    canvas.addEventListener('click', event => {
      if (dragged) event.stopPropagation();
    });

    function anchor(point) {
      sample.copy(point).project(viewCamera);
      return { x: (sample.x + 1) * sceneWidth / 2, y: (1 - sample.y) * sceneHeight / 2 };
    }

    function placeAxis() {
      const front = Math.cos(controls.getAzimuthalAngle());
      const opacity = THREE.MathUtils.smoothstep(Math.abs(front), .19, .42);
      chartAxis.style.opacity = String(opacity);
      if (!opacity) return;

      const labelRow = Math.sign(front) * axisDepth;
      const lastWeek = WEEK_COUNT - 1;
      const first = anchor(axisPoint.set(-lastWeek / 2, 0, labelRow));
      const last = anchor(axisPoint.set(lastWeek / 2, 0, labelRow));
      const weekSpacing = Math.abs(last.x - first.x) / lastWeek;

      for (const [index, { week, element }] of monthMarkers.entries()) {
        const point = anchor(axisPoint.set(week - lastWeek / 2, 0, labelRow));
        const stagger = weekSpacing < 5.5 && index % 2 !== 0 ? 20 : 0;
        element.style.left = `${point.x}px`;
        element.style.top = `${point.y + 9 + stagger}px`;
      }
    }

    function renderView() {
      if (!sceneWidth || !sceneHeight) return;
      camera.updateMatrixWorld();
      const bounds = projectedBounds();
      const tilt = controls.getPolarAngle();
      const perspectiveWeight = THREE.MathUtils.smoothstep(tilt, .025, .9);
      const usePerspective = perspectiveWeight > .01;
      const distance = usePerspective ? cameraDistance / perspectiveWeight : cameraDistance;
      const extraDistance = distance - cameraDistance;
      const depthScale = usePerspective ? Math.max(1, distance / (extraDistance - bounds.max.z - .5)) : 1;
      const matrix = camera.matrixWorldInverse.elements;
      const paddingX = Math.abs(matrix[0]) * width + Math.abs(matrix[8]) * barDepth;
      const paddingY = Math.abs(matrix[1]) * width + Math.abs(matrix[9]) * barDepth;
      // Keep the fit centered on the original target so cursor zoom can shift the camera.
      projectedTarget.copy(target).applyMatrix4(camera.matrixWorldInverse);
      const halfSpanX = Math.max(projectedTarget.x - bounds.min.x, bounds.max.x - projectedTarget.x);
      const halfSpanY = Math.max(projectedTarget.y - bounds.min.y, bounds.max.y - projectedTarget.y);
      const frameWidth = (Math.max(initialSize.x, 2 * halfSpanX) + paddingX) * depthScale;
      const frameHeight = (Math.max(initialSize.y, 2 * halfSpanY) + paddingY) * depthScale;
      const horizontalMargin = THREE.MathUtils.clamp(sceneWidth * .065, 24, 132);
      const availableHeight = Math.max(1, sceneHeight - topPadding - bottomPadding);
      const scale = Math.min(Math.max(1, sceneWidth - horizontalMargin) / frameWidth, availableHeight / frameHeight);
      const halfWidth = sceneWidth / (2 * scale);
      const halfHeight = sceneHeight / (2 * scale);
      const verticalShift = (bottomPadding - topPadding) / 2;
      const verticalOffset = verticalShift / scale;
      Object.assign(camera, {
        left: -halfWidth, right: halfWidth,
        top: halfHeight - verticalOffset, bottom: -halfHeight - verticalOffset
      });
      camera.updateProjectionMatrix();
      // Match the orthographic scale at the orbit target as perspective comes in.
      viewCamera = camera;
      if (usePerspective) {
        perspective.position.copy(camera.position).addScaledVector(sample.setFromMatrixColumn(camera.matrixWorld, 2), extraDistance);
        perspective.quaternion.copy(camera.quaternion);
        perspective.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfHeight / distance));
        perspective.near = extraDistance + camera.near;
        perspective.far = extraDistance + camera.far;
        perspective.zoom = camera.zoom;
        perspective.setViewOffset(sceneWidth, sceneHeight, 0, verticalShift * camera.zoom, sceneWidth, sceneHeight);
        perspective.updateMatrixWorld();
        viewCamera = perspective;
      }
      floor.material.opacity = .13 * THREE.MathUtils.smoothstep(tilt, .05, .6);
      const activeCamera = (cameraMotion?.angled ?? tilt >= .025) ? '3d' : 'top';
      for (const button of cameraButtons) {
        const pressed = String(button.dataset.camera === activeCamera);
        if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
      }
      placeAxis();
      renderer.render(scene, viewCamera);
      if (selected >= 0 && sceneView) positionTooltip();
    }

    function cancelCameraMotion() {
      clearTimeout(openingTimer);
      cameraMotion?.clock.cancel();
      cameraMotion = undefined;
      controls.enableDamping = !motionPreference.matches;
    }

    function applyCameraPose(from, phi, theta, progress) {
      const azimuthDelta = Math.atan2(Math.sin(theta - from.theta), Math.cos(theta - from.theta));
      sample.setFromSphericalCoords(
        from.radius,
        THREE.MathUtils.lerp(from.phi, phi, progress),
        from.theta + azimuthDelta * progress
      );
      camera.position.copy(controls.target).add(sample);
      controls.update();
    }

    function alignCamera(angled, opening = false) {
      cancelCameraMotion();
      const from = new THREE.Spherical().setFromVector3(sample.copy(camera.position).sub(controls.target));
      const phi = angled ? 1.02 : .000001;
      const theta = angled ? .33 : 0;
      if (Math.abs(from.phi - phi) < .00001 && Math.abs(from.theta - theta) < .00001) {
        renderView();
        return;
      }
      controls.enableDamping = false;
      controls.update();
      if (motionPreference.matches) {
        applyCameraPose(from, phi, theta, 1);
        renderView();
        return;
      }
      const duration = opening ? 900 : 440;
      const clock = new Animation(new KeyframeEffect(null, [], {
        duration,
        easing: opening ? 'cubic-bezier(0.23, 1, 0.32, 1)' : 'cubic-bezier(0.77, 0, 0.175, 1)',
        fill: 'both'
      }));
      clock.currentTime = 0;
      cameraMotion = { angled, clock, duration, from, phi, theta, lastFrame: undefined };
      requestFrame();
    }

    function requestFrame() {
      if (!frame) frame = requestAnimationFrame(renderFrame);
    }

    function renderFrame(timestamp) {
      frame = 0;
      if (cameraMotion) {
        const { clock, duration, from, phi, theta, lastFrame } = cameraMotion;
        // Keep a slow frame from skipping most of the camera movement.
        clock.currentTime = Math.min(duration, clock.currentTime + Math.min(64, timestamp - (lastFrame ?? timestamp)));
        cameraMotion.lastFrame = timestamp;
        const progress = clock.effect.getComputedTiming().progress ?? 0;
        applyCameraPose(from, phi, theta, progress);
        if (progress >= 1) cancelCameraMotion();
        else requestFrame();
      } else if (controls.enableDamping) {
        controls.update();
      }
      renderView();
    }

    controls.addEventListener('change', () => {
      if (!cameraMotion) requestFrame();
    });
    controls.addEventListener('start', () => {
      cancelCameraMotion();
      requestFrame();
    });

    function resize() {
      const bounds = sceneHost.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const desiredRatio = THREE.MathUtils.clamp(window.devicePixelRatio || 1, 1.5, 3);
      // Limit supersampling on large fullscreen canvases.
      const pixelLimit = Math.max(1, Math.sqrt(12_000_000 / (bounds.width * bounds.height)));
      const pixelRatio = Math.min(desiredRatio, pixelLimit);
      if (sceneWidth !== bounds.width || sceneHeight !== bounds.height || renderer.getPixelRatio() !== pixelRatio) {
        sceneWidth = bounds.width;
        sceneHeight = bounds.height;
        renderer.setDrawingBufferSize(sceneWidth, sceneHeight, pixelRatio);
      }
      topPadding = header.getBoundingClientRect().bottom - bounds.top + 10;
      bottomPadding = bounds.bottom - footer.getBoundingClientRect().top + 52;
      renderView();
    }

    resize();
    const resizeObserver = new ResizeObserver(resize);
    for (const element of [sceneHost, header, footer]) resizeObserver.observe(element);
    window.addEventListener('resize', resize);

    return {
      introduceCamera() {
        if (motionPreference.matches) alignCamera(true);
        else openingTimer = setTimeout(() => alignCamera(true, true), 280);
      },
      setCamera(angled) {
        if (cameraMotion?.angled !== angled) alignCamera(angled);
      },
      updateView() {
        updateBars();
        renderView();
      },
      zoomBy(factor) {
        cancelCameraMotion();
        camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
        renderView();
      },
      anchor: index => anchor(points[index]),
      highlight(index) {
        if (index === highlighted) return;
        if (highlighted >= 0) bars.setColorAt(highlighted, fills[highlighted]);
        if (index >= 0) bars.setColorAt(index, highlightColor);
        highlighted = index;
        bars.instanceColor.needsUpdate = true;
        renderer.render(scene, viewCamera);
      },
      pick(event) {
        if (event.target !== canvas) return -1;
        const bounds = canvas.getBoundingClientRect();
        pointer.set(
          (event.clientX - bounds.left) / bounds.width * 2 - 1,
          1 - (event.clientY - bounds.top) / bounds.height * 2
        );
        ray.setFromCamera(pointer, viewCamera);
        return ray.intersectObject(bars, false)[0]?.instanceId ?? -1;
      }
    };
  }

  async function loadScene() {
    try {
      const [THREE, { OrbitControls }] = await Promise.all([
        import('https://cdn.jsdelivr.net/npm/three@0.180.0/+esm'),
        import('https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/controls/OrbitControls.js/+esm')
      ]);
      sceneView = makeScene(THREE, OrbitControls);
      notice.hidden = true;
      footer.dataset.ready = 'true';
      sceneView.introduceCamera();
      if (chart.matches(':focus-visible') && selected < 0) setSelection(0, true);
    } catch {
      for (const button of buttons) button.disabled = true;
      notice.textContent = 'The 3D chart could not load.';
    }
  }

  loadScene();
})();
