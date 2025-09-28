// Optional JavaScript goes here
console.log("Static site loaded!");

(() => {
  const canvas = document.getElementById('visualizer');
  if (!canvas) return;

  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const ctx = canvas.getContext('2d');

  const fileInput = document.getElementById('fileInput');
  const micBtn = document.getElementById('micBtn');
  const playPauseBtn = document.getElementById('playPause');
  const stopBtn = document.getElementById('stopBtn');
  const modeSelect = document.getElementById('modeSelect');
  const smoothingSlider = document.getElementById('smoothing');
  const intensitySlider = document.getElementById('intensity');

  let audioCtx;
  let analyser;
  let sourceNode;
  let gainNode;
  let micStream;
  let usingMic = false;

  let freqData;
  let timeData;

  let rafId;
  let gradient;
  let canvasW = 0;
  let canvasH = 0;

  const audioEl = new Audio();
  audioEl.preload = 'auto';
  audioEl.crossOrigin = 'anonymous';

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
    // Do not route mic to speakers to avoid feedback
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

    gradient = ctx.createLinearGradient(0, 0, rect.width, 0);
    gradient.addColorStop(0, '#7dd3fc');
    gradient.addColorStop(0.5, '#a78bfa');
    gradient.addColorStop(1, '#f472b6');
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

  function drawSpectrum(freq) {
    clearCanvas(0.16);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;

    const bars = 96;
    const step = Math.floor(freq.length / bars);
    const barWidth = (w / bars) * 0.72;

    ctx.save();
    ctx.translate(0, 0);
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

  // Simple particle system driven by bass energy
  const particles = [];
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
      default:
        drawSpectrum(freqData);
    }

    rafId = requestAnimationFrame(render);
  }

  function play() {
    ensureAudioCtx();
    audioCtx.resume();
    if (usingMic) {
      if (!rafId) render();
      return;
    }
    audioEl.play();
  }

  function pause() {
    if (usingMic) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      return;
    }
    audioEl.pause();
  }

  function stop() {
    if (usingMic) {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      clearCanvas(1);
      return;
    }
    audioEl.pause();
    audioEl.currentTime = 0;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    clearCanvas(1);
  }

  // UI handlers
  window.addEventListener('resize', () => {
    const beforeMode = modeSelect.value;
    setCanvasSize();
    // re-init gradient based visuals
    if (beforeMode === 'particles') {
      initParticles();
    }
  });

  fileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    usingMic = false;
    micBtn.classList.remove('active');
    if (micStream) {
      micStream.getTracks().forEach(t => t.stop());
      micStream = null;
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

  playPauseBtn.addEventListener('click', () => {
    if (usingMic) {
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
    if (modeSelect.value === 'particles') initParticles();
  });

  smoothingSlider.addEventListener('input', () => {
    if (analyser) analyser.smoothingTimeConstant = parseFloat(smoothingSlider.value);
  });

  intensitySlider.addEventListener('input', () => {
    if (gainNode) gainNode.gain.value = parseFloat(intensitySlider.value);
  });

  // initial
  setCanvasSize();
  clearCanvas(1);
})();