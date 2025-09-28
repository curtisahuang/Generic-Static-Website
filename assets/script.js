// Optional JavaScript goes here
console.log("Static site loaded!");

(() => {
  const canvas = document.getElementById('visualizer');
  if (!canvas) return;

  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const ctx = canvas.getContext('2d');

  // Controls
  const fileInput = document.getElementById('fileInput');
  const micBtn = document.getElementById('micBtn');
  const playPauseBtn = document.getElementById('playPause');
  const stopBtn = document.getElementById('stopBtn');
  const modeSelect = document.getElementById('modeSelect');
  const smoothingSlider = document.getElementById('smoothing');
  const intensitySlider = document.getElementById('intensity');
  const themeSelect = document.getElementById('themeSelect');
  const fsBtn = document.getElementById('fsBtn');

  // YouTube controls
  const ytUrlInput = document.getElementById('youtubeUrl');
  const loadYoutubeBtn = document.getElementById('loadYoutube');
  const captureTabBtn = document.getElementById('captureTabBtn');
  const ytContainer = document.getElementById('ytContainer');

  // Web Audio
  let audioCtx;
  let analyser;
  let sourceNode;
  let gainNode;

  // Streams
  let micStream;
  let tabStream;

  // State
  let usingMic = false;
  let usingTab = false;

  // Data
  let freqData;
  let timeData;

  // Render
  let rafId;
  let gradient;
  let canvasW = 0;
  let canvasH = 0;

  // Color animation
  let hueBase = 0;

  // Spectrogram buffer
  let specCanvas = null, specCtx = null;

  // Particles/Stars
  const particles = [];
  const stars = [];

  // File audio element
  const audioEl = new Audio();
  audioEl.preload = 'auto';
  audioEl.crossOrigin = 'anonymous';

  // YouTube
  let ytApiLoaded = false;
  let ytApiReady = false;
  let ytPlayer = null;
  let pendingVideoId = null;

  function ensureAudioCtx() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = parseFloat(smoothingSlider.value);
      gainNode = audioCtx.createGain();
      gainNode.gain.value = parseFloat(intensitySlider.value);
    }
  }

  function connectGraphForFile() {
    disconnectGraph();
    ensureAudioCtx();
    sourceNode = audioCtx.createMediaElementSource(audioEl);
    sourceNode.connect(gainNode);
    gainNode.connect(analyser);
    analyser.connect(audioCtx.destination);
    allocateDataArrays();
  }

  function connectGraphForMic(stream) {
    disconnectGraph();
    ensureAudioCtx();
    micStream = stream;
    sourceNode = audioCtx.createMediaStreamSource(stream);
    sourceNode.connect(analyser);
    allocateDataArrays();
  }

  function connectGraphForStream(stream) {
    disconnectGraph();
    ensureAudioCtx();
    sourceNode = audioCtx.createMediaStreamSource(stream);
    sourceNode.connect(analyser);
    allocateDataArrays();
  }

  function disconnectGraph() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (sourceNode) {
      try { sourceNode.disconnect(); } catch {}
      sourceNode = null;
    }
    if (analyser) {
      try { analyser.disconnect(); } catch {}
    }
    if (gainNode) {
      try { gainNode.disconnect(); } catch {}
    }
  }

  function allocateDataArrays() {
    freqData = new Uint8Array(analyser.frequencyBinCount);
    timeData = new Uint8Array(analyser.fftSize);
  }

  function setCanvasSize() {
    const rect = canvas.getBoundingClientRect();
    canvasW = Math.max(1, Math.floor(rect.width * dpr));
    canvasH = Math.max(1, Math.floor(rect.height * dpr));
    canvas.width = canvasW;
    canvas.height = canvasH;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    updateGradient();
  }

  function updateGradient() {
    const rect = canvas.getBoundingClientRect();
    const colors = getThemeColors(themeSelect ? themeSelect.value : 'aurora');
    gradient = ctx.createLinearGradient(0, 0, rect.width, 0);
    const n = colors.length - 1;
    for (let i = 0; i <= n; i++) {
      gradient.addColorStop(n ? i / n : 0, colors[i]);
    }
  }

  function getThemeColors(theme) {
    switch (theme) {
      case 'sunset':
        return ['#ff9a8b', '#fbd786', '#f7797d'];
      case 'neon':
        return ['#22d3ee', '#a3e635', '#facc15'];
      case 'fire':
        return ['#f59e0b', '#ef4444', '#dc2626'];
      case 'ice':
        return ['#60a5fa', '#22d3ee', '#a5b4fc'];
      case 'rainbow': {
        const h1 = hueBase % 360;
        const h2 = (h1 + 90) % 360;
        const h3 = (h1 + 180) % 360;
        const h4 = (h1 + 270) % 360;
        return [
          `hsl(${h1}, 90%, 65%)`,
          `hsl(${h2}, 90%, 65%)`,
          `hsl(${h3}, 90%, 65%)`,
          `hsl(${h4}, 90%, 65%)`
        ];
      }
      case 'aurora':
      default:
        return ['#7dd3fc', '#a78bfa', '#f472b6'];
    }
  }

  function hexToRgb(hex) {
    const s = hex.replace('#', '');
    const bigint = parseInt(s.length === 3 ? s.split('').map(c => c + c).join('') : s, 16);
    return { r: (bigint >> 16) & 255, g: (bigint >> 8) & 255, b: bigint & 255 };
  }

  function lerp(a, b, t) { return a + (b - a) * t; }

  function lerpColor(c1, c2, t) {
    const a = typeof c1 === 'string' && c1.startsWith('#') ? hexToRgb(c1) : c1;
    const b = typeof c2 === 'string' && c2.startsWith('#') ? hexToRgb(c2) : c2;
    const r = Math.round(lerp(a.r, b.r, t));
    const g = Math.round(lerp(a.g, b.g, t));
    const b2 = Math.round(lerp(a.b, b.b, t));
    return `rgb(${r}, ${g}, ${b2})`;
  }

  function colorAt(t) {
    const theme = themeSelect ? themeSelect.value : 'aurora';
    if (theme === 'rainbow') {
      const h = (hueBase + t * 360) % 360;
      return `hsl(${h}, 90%, 65%)`;
    }
    const cols = getThemeColors(theme);
    if (cols.length === 1) return cols[0];
    const p = Math.max(0, Math.min(0.9999, t));
    const idx = Math.floor(p * (cols.length - 1));
    const frac = p * (cols.length - 1) - idx;
    return lerpColor(cols[idx], cols[Math.min(idx + 1, cols.length - 1)], frac);
  }

  function average(arr, start = 0, end = arr.length) {
    let sum = 0;
    for (let i = start; i < end; i++) sum += arr[i];
    return sum / Math.max(1, end - start);
  }

  function clearCanvas(alpha = 0.18) {
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#0a0f1a';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // Visualisers
  function drawSpectrum(freq) {
    clearCanvas(0.16);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;

    const bars = 96;
    const step = Math.floor(freq.length / bars);
    const barWidth = (w / bars) * 0.72;

    ctx.save();
    for (let i = 0; i < bars; i++) {
      const v = freq[i * step] / 255;
      const x = i * (w / bars) + ((w / bars) - barWidth) / 2;
      const bh = Math.max(2, v * (h - 20));
      const y = h - bh;
      const r = 6;
      ctx.fillStyle = gradient;
      roundRect(ctx, x, y, barWidth, bh, r);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawMirror(freq) {
    clearCanvas(0.16);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;

    const bars = 80;
    const step = Math.floor(freq.length / bars);
    const barWidth = (w / (bars * 2)) * 0.7;

    ctx.save();
    ctx.translate(w / 2, h / 2);
    for (let i = 0; i < bars; i++) {
      const v = freq[i * step] / 255;
      const bh = Math.max(2, v * (h / 2 - 16));
      const yTop = -bh - 8;
      const yBot = 8;

      const r = 6;
      ctx.fillStyle = gradient;

      // Left
      roundRect(ctx, -(i + 1) * (barWidth + 4), yTop, barWidth, bh, r);
      ctx.fill();
      roundRect(ctx, -(i + 1) * (barWidth + 4), yBot, barWidth, bh, r);
      ctx.fill();

      // Right
      roundRect(ctx, i * (barWidth + 4), yTop, barWidth, bh, r);
      ctx.fill();
      roundRect(ctx, i * (barWidth + 4), yBot, barWidth, bh, r);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawWaveform(time) {
    clearCanvas(0.08);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;

    ctx.save();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#93c5fd';
    ctx.beginPath();

    const len = time.length;
    for (let i = 0; i < len; i++) {
      const v = time[i] / 255;
      const x = (i / (len - 1)) * w;
      const y = (0.5 + (v - 0.5) * 0.9) * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#c4b5fd';
    ctx.stroke();
    ctx.restore();
  }

  function drawRadial(freq) {
    clearCanvas(0.14);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(w, h) * 0.22;

    const bars = 140;
    const step = Math.floor(freq.length / bars);

    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < bars; i++) {
      const v = freq[i * step] / 255;
      const angle = (i / bars) * Math.PI * 2;
      const len = Math.max(10, v * (Math.min(w, h) * 0.28));
      const x1 = Math.cos(angle) * radius;
      const y1 = Math.sin(angle) * radius;
      const x2 = Math.cos(angle) * (radius + len);
      const y2 = Math.sin(angle) * (radius + len);

      ctx.strokeStyle = gradient;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawGlow(freq) {
    clearCanvas(0.1);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;

    const bars = 110;
    const step = Math.floor(freq.length / bars);
    const barWidth = (w / bars) * 0.65;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < bars; i++) {
      const v = freq[i * step] / 255;
      const x = i * (w / bars) + ((w / bars) - barWidth) / 2;
      const bh = Math.max(1.5, (v ** 1.2) * (h - 30));
      const y = h - bh;
      const r = 6;
      const t = i / (bars - 1);
      const col = colorAt(t);
      ctx.shadowBlur = 18 + v * 38;
      ctx.shadowColor = col;
      ctx.fillStyle = col;
      roundRect(ctx, x, y, barWidth, bh, r);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRings(freq) {
    clearCanvas(0.12);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    const cx = w / 2;
    const cy = h / 2;
    const rings = 6;
    const minR = Math.min(w, h) * 0.14;
    const maxR = Math.min(w, h) * 0.46;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < rings; i++) {
      const start = Math.floor((i / rings) * freq.length);
      const end = Math.floor(((i + 1) / rings) * freq.length);
      const energy = average(freq, start, end) / 255;
      const radius = minR + (i / (rings - 1)) * (maxR - minR);
      const col = colorAt(i / (rings - 1));
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 + energy * 18;
      ctx.shadowBlur = 12 + energy * 34;
      ctx.shadowColor = col;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function initParticles(count = 160) {
    particles.length = 0;
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.6,
        vy: (Math.random() - 0.5) * 0.6,
        r: 1 + Math.random() * 2.4,
        hue: 190 + Math.random() * 140
      });
    }
  }

  function drawParticles(freq) {
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;

    clearCanvas(0.08);

    const bassBins = Math.max(8, Math.floor(freq.length * 0.08));
    const bass = average(freq, 0, bassBins) / 255;

    if (!particles.length) initParticles();

    ctx.save();
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const speed = 0.6 + bass * 2.2;
      p.x += p.vx * speed;
      p.y += p.vy * speed;

      if (p.x < -20) p.x = w + 10;
      if (p.x > w + 20) p.x = -10;
      if (p.y < -20) p.y = h + 10;
      if (p.y > h + 20) p.y = -10;

      const size = p.r * (0.6 + bass * 2.0);
      ctx.fillStyle = `hsla(${p.hue}, 85%, ${60 + bass * 30}%, ${0.45 + bass * 0.35})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2, false);
      ctx.fill();
    }
    ctx.restore();

    // connective lines
    ctx.save();
    ctx.globalAlpha = 0.12 + bass * 0.28;
    ctx.strokeStyle = '#a78bfa';
    for (let i = 0; i < particles.length; i++) {
      const p1 = particles[i];
      for (let j = i + 1; j < i + 6 && j < particles.length; j++) {
        const p2 = particles[j];
        const dx = p1.x - p2.x;
        const dy = p1.y - p2.y;
        const dist2 = dx * dx + dy * dy;
        if (dist2 < 130 * 130) {
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // Starfield mode
  function initStars(count = 220) {
    stars.length = 0;
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    const cx = w / 2, cy = h / 2;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * 12;
      const speed = 0.4 + Math.random() * 1.2;
      stars.push({
        x: cx + Math.cos(angle) * r,
        y: cy + Math.sin(angle) * r,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 0.6 + Math.random() * 1.6,
        t: Math.random()
      });
    }
  }

  function drawStarfield(freq) {
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    const cx = w / 2, cy = h / 2;

    clearCanvas(0.12);
    const bass = average(freq, 0, Math.max(8, Math.floor(freq.length * 0.08))) / 255;

    if (!stars.length) initStars();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const sp = 0.7 + bass * 3.0;
      s.x += s.vx * sp;
      s.y += s.vy * sp;

      const dx = s.x - cx, dy = s.y - cy;
      const maxDist = Math.max(w, h);
      if (dx * dx + dy * dy > (maxDist * maxDist)) {
        const angle = Math.random() * Math.PI * 2;
        const r = Math.random() * 10;
        const base = 0.4 + Math.random() * 1.2;
        s.x = cx + Math.cos(angle) * r;
        s.y = cy + Math.sin(angle) * r;
        s.vx = Math.cos(angle) * base;
        s.vy = Math.sin(angle) * base;
        s.size = 0.6 + Math.random() * 1.6;
        s.t = Math.random();
      }

      const col = colorAt(s.t);
      ctx.fillStyle = col;
      ctx.shadowBlur = 8 + bass * 24;
      ctx.shadowColor = col;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * (0.6 + bass * 1.8), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Spectrogram mode
  function initSpectrogramBuffer() {
    const w = Math.floor(canvas.width / dpr);
    const h = Math.floor(canvas.height / dpr);
    specCanvas = document.createElement('canvas');
    specCanvas.width = w;
    specCanvas.height = h;
    specCtx = specCanvas.getContext('2d');
    specCtx.fillStyle = '#000';
    specCtx.fillRect(0, 0, w, h);
  }

  function drawSpectrogram(freq) {
    const w = Math.floor(canvas.width / dpr);
    const h = Math.floor(canvas.height / dpr);
    if (!specCanvas || specCanvas.width !== w || specCanvas.height !== h) {
      initSpectrogramBuffer();
    }

    specCtx.drawImage(specCanvas, -1, 0);
    for (let y = 0; y < h; y++) {
      const k = Math.floor((1 - y / h) * (freq.length - 1));
      const v = freq[k] / 255;
      const col = colorAt(v);
      specCtx.fillStyle = col;
      specCtx.globalAlpha = 0.35 + v * 0.65;
      specCtx.fillRect(w - 1, y, 1, 1);
    }

    clearCanvas(0.08);
    ctx.drawImage(specCanvas, 0, 0, w, h);
  }

  function roundRect(c, x, y, w, h, r) {
    r = Math.min(r, w * 0.5, h * 0.5);
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function render() {
    if (!analyser) return;
    analyser.getByteFrequencyData(freqData);
    analyser.getByteTimeDomainData(timeData);

    if (themeSelect && themeSelect.value === 'rainbow') {
      hueBase = (hueBase + 0.8) % 360;
      updateGradient();
    }

    const mode = modeSelect.value;
    switch (mode) {
      case 'waveform':
        drawWaveform(timeData);
        break;
      case 'radial':
        drawRadial(freqData);
        break;
      case 'mirror':
        drawMirror(freqData);
        break;
      case 'particles':
        drawParticles(freqData);
        break;
      case 'glow':
        drawGlow(freqData);
        break;
      case 'rings':
        drawRings(freqData);
        break;
      case 'starfield':
        drawStarfield(freqData);
        break;
      case 'spectrogram':
        drawSpectrogram(freqData);
        break;
      default:
        drawSpectrum(freqData);
    }

    rafId = requestAnimationFrame(render);
  }

  function play() {
    ensureAudioCtx();
    audioCtx.resume();
    if (usingMic || usingTab) {
      if (!rafId) render();
      return;
    }
    audioEl.play();
  }

  function pause() {
    if (usingMic || usingTab) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      return;
    }
    audioEl.pause();
  }

  function stop() {
    if (usingMic || usingTab) {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      if (usingMic && micStream) {
        micStream.getTracks().forEach(t => t.stop());
        micStream = null;
      }
      if (usingTab && tabStream) {
        tabStream.getTracks().forEach(t => t.stop());
        tabStream = null;
      }
      usingMic = false;
      usingTab = false;
      clearCanvas(1);
      return;
    }
    audioEl.pause();
    audioEl.currentTime = 0;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    clearCanvas(1);
  }

  function toggleFullscreen() {
    const doc = document;
    if (!doc.fullscreenElement && !(doc).webkitFullscreenElement) {
      const el = canvas;
      if (el.requestFullscreen) el.requestFullscreen();
      else if ((el).webkitRequestFullscreen) (el).webkitRequestFullscreen();
    } else {
      if (doc.exitFullscreen) doc.exitFullscreen();
      else if ((doc).webkitExitFullscreen) (doc).webkitExitFullscreen();
    }
  }

  // YouTube IFrame API
  function loadYouTubeApi() {
    if (ytApiLoaded) return;
    ytApiLoaded = true;
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
    window.onYouTubeIframeAPIReady = () => {
      ytApiReady = true;
      if (pendingVideoId) createOrLoadPlayer(pendingVideoId);
    };
  }

  function parseYouTubeId(url) {
    if (!url) return null;
    try {
      const u = new URL(url);
      if (u.hostname.includes('youtu.be')) {
        const id = u.pathname.slice(1).split('/')[0];
        return id || null;
      }
      if (u.hostname.includes('youtube.com')) {
        if (u.searchParams.get('v')) return u.searchParams.get('v');
        let m = u.pathname.match(/\/embed\/([\w-]{6,})/);
        if (m) return m[1];
        m = u.pathname.match(/\/shorts\/([\w-]{6,})/);
        if (m) return m[1];
      }
    } catch {}
    // maybe it's already an ID
    if (/^[\w-]{6,}$/.test(url)) return url;
    return null;
  }

  function createOrLoadPlayer(videoId) {
    loadYouTubeApi();
    pendingVideoId = videoId;
    if (!ytApiReady) return;
    if (ytContainer) ytContainer.classList.remove('hidden');

    if (ytPlayer) {
      ytPlayer.loadVideoById({ videoId });
      return;
    }
    ytPlayer = new YT.Player('ytPlayer', {
      width: '100%',
      height: '100%',
      videoId,
      playerVars: {
        autoplay: 0,
        playsinline: 1,
        modestbranding: 1,
        rel: 0,
        origin: location.origin
      },
      events: {
        onReady: () => {},
        onError: (e) => {
          console.warn('YouTube player error', e && e.data);
        }
      }
    });
  }

  // Capture tab audio helper (used by both the button and YouTube load)
  async function captureTabAudio() {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true
      });
      usingTab = true;
      usingMic = false;

      if (micStream) {
        micStream.getTracks().forEach(t => t.stop());
        micStream = null;
      }

      tabStream = stream;
      if (!(stream.getAudioTracks && stream.getAudioTracks().length)) {
        alert('No audio track captured. Enable "Share tab audio" in the picker.');
      }

      connectGraphForStream(stream);

      const track = stream.getAudioTracks && stream.getAudioTracks()[0];
      if (track) {
        track.onended = () => {
          usingTab = false;
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
          clearCanvas(1);
        };
      }

      render();
      playPauseBtn.disabled = false;
      stopBtn.disabled = false;
    } catch (err) {
      alert('Tab audio capture was cancelled or not permitted.');
    }
  }

  // UI handlers
  window.addEventListener('resize', () => {
    const beforeMode = modeSelect.value;
    setCanvasSize();
    if (beforeMode === 'particles') {
      initParticles();
    } else if (beforeMode === 'starfield') {
      initStars();
    } else if (beforeMode === 'spectrogram') {
      initSpectrogramBuffer();
    }
  });

  document.addEventListener('fullscreenchange', () => {
    setCanvasSize();
    if (fsBtn) fsBtn.textContent = document.fullscreenElement ? 'Exit Fullscreen' : 'Fullscreen';
  });

  canvas.addEventListener('dblclick', toggleFullscreen);
  if (fsBtn) fsBtn.addEventListener('click', toggleFullscreen);
  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'f') toggleFullscreen();
  });

  fileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    usingMic = false;
    usingTab = false;
    micBtn.classList.remove('active');
    if (micStream) {
      micStream.getTracks().forEach(t => t.stop());
      micStream = null;
    }
    if (tabStream) {
      tabStream.getTracks().forEach(t => t.stop());
      tabStream = null;
    }

    connectGraphForFile();
    const url = URL.createObjectURL(file);
    audioEl.src = url;

    audioEl.onplay = () => {
      playPauseBtn.textContent = 'Pause';
      stopBtn.disabled = false;
      if (!rafId) render();
    };
    audioEl.onpause = () => {
      playPauseBtn.textContent = 'Play';
    };
    audioEl.onended = () => {
      playPauseBtn.textContent = 'Play';
      stopBtn.disabled = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    playPauseBtn.disabled = false;
    stopBtn.disabled = true;
  });

  micBtn.addEventListener('click', () => {
    if (!usingMic) {
      navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      }).then(stream => {
        usingMic = true;
        usingTab = false;
        if (tabStream) {
          tabStream.getTracks().forEach(t => t.stop());
          tabStream = null;
        }
        micBtn.textContent = 'Mic On';
        micBtn.classList.add('active');
        playPauseBtn.disabled = false;
        stopBtn.disabled = false;
        connectGraphForMic(stream);
        render();
      }).catch(() => {
        alert('Microphone access was denied.');
      });
    } else {
      usingMic = false;
      micBtn.textContent = 'Use Microphone';
      micBtn.classList.remove('active');
      if (micStream) {
        micStream.getTracks().forEach(t => t.stop());
        micStream = null;
      }
      stop();
    }
  });

  if (loadYoutubeBtn) {
    loadYoutubeBtn.addEventListener('click', async () => {
      const val = ytUrlInput && ytUrlInput.value.trim();
      const id = parseYouTubeId(val);
      if (!id) {
        alert('Enter a valid YouTube URL or video ID.');
        return;
      }
      createOrLoadPlayer(id);
      // Immediately prompt to capture this tab's audio so the visualiser can react
      await captureTabAudio();
    });
  }

  if (captureTabBtn) {
    captureTabBtn.addEventListener('click', () => {
      captureTabAudio();
    });
  }

  playPauseBtn.addEventListener('click', () => {
    if (usingMic || usingTab) {
      if (rafId) pause();
      else play();
      playPauseBtn.textContent = rafId ? 'Pause' : 'Play';
      return;
    }
    if (audioEl.paused) play();
    else pause();
    playPauseBtn.textContent = audioEl.paused ? 'Play' : 'Pause';
  });

  stopBtn.addEventListener('click', stop);

  modeSelect.addEventListener('change', () => {
    const v = modeSelect.value;
    if (v === 'particles') initParticles();
    if (v === 'starfield') initStars();
    if (v === 'spectrogram') initSpectrogramBuffer();
  });

  smoothingSlider.addEventListener('input', () => {
    if (analyser) analyser.smoothingTimeConstant = parseFloat(smoothingSlider.value);
  });

  intensitySlider.addEventListener('input', () => {
    if (gainNode) gainNode.gain.value = parseFloat(intensitySlider.value);
  });

  if (themeSelect) {
    themeSelect.addEventListener('change', () => {
      updateGradient();
      if (!rafId) clearCanvas(1);
    });
  }

  // initial
  setCanvasSize();
  clearCanvas(1);
})();