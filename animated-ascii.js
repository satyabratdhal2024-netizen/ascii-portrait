/* ASCII Portrait · local image processing · MIT */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const canvas = $("portrait"), ctx = canvas.getContext("2d");
  const source = document.createElement("canvas");
  const input = source.getContext("2d", { willReadFrequently: true });
  const modes = document.querySelectorAll("[data-mode]");
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
  const luma = (r, g, b) => (54 * r + 183 * g + 19 * b) >> 8;
  const CW = 6, CH = 10;
  const levels = { ascii: 60, diagram: 50 };
  let paper = false;
  try { paper = localStorage.getItem("ascii-theme") === "paper"; } catch {}
  let mode = "ascii", ready = false, settings, bg, imageName = "portrait";
  let rebuildTimer, noticeTimer, loading = false, pending = null;
  let calibration = null, debug = false;
  let playing = false, timer = 0, frameId = 0, base = null;
  let started = 0, reveal = false, hair = [], ripple = null;
  const pointer = { x: 0.5, y: 0.5 };
  const background = () => paper ? "#faf9f5" : "#060709";

  function notice(message, ms = 3200) {
    clearTimeout(noticeTimer);
    $("toast").textContent = message;
    $("toast").hidden = !message;
    if (ms && message) noticeTimer = setTimeout(() => notice(""), ms);
  }

  // Make one small alpha mask per character. Rank by actual ink coverage
  // so the same brightness ramp works across different monospace fonts.
  function makeGlyphs() {
    const letters = " .:,-+=*xvcoeazsufnhkXZO#8%MW@";
    const temp = document.createElement("canvas");
    temp.width = CW;
    temp.height = CH;
    const t = temp.getContext("2d", { willReadFrequently: true });
    t.font = 'bold 10px "Courier New", monospace';
    t.textAlign = "center";
    const glyphs = Array.from(letters, ch => {
      t.clearRect(0, 0, CW, CH);
      t.fillText(ch, CW / 2, 8, CW);
      const alpha = t.getImageData(0, 0, CW, CH).data.filter((_, i) => i % 4 === 3);
      return { alpha, ink: alpha.reduce((sum, a) => sum + a, 0) };
    });
    return glyphs.sort((a, b) => a.ink - b.ink);
  }
  let glyphs;

  // Sample across the image, not just the edges. Window chrome or a thin
  // frame can have a completely different colour from the main background.
  function analyze() {
    const probe = document.createElement("canvas");
    const w = probe.width = Math.min(128, source.width);
    const h = probe.height = Math.min(128, source.height);
    const c = probe.getContext("2d", { willReadFrequently: true });
    c.imageSmoothingEnabled = false;
    c.drawImage(source, 0, 0, w, h);
    const p = c.getImageData(0, 0, w, h).data;
    probe.width = 0;
    const counts = new Uint16Array(4097);
    let best = 0, index = 0, dominant = 0;
    for (let i = 0; i < p.length; i += 4) {
      const bin = p[i + 3] < 80 ? 4096 : (p[i] >> 4) * 256 + (p[i + 1] >> 4) * 16 + (p[i + 2] >> 4);
      if (++counts[bin] > best) { best = counts[bin]; index = i; dominant = bin; }
    }
    const r = p[index], g = p[index + 1], b = p[index + 2];
    const clear = dominant === 4096;
    const flat = best > w * h * 0.38;
    // Diagrams typically use a few repeated colours even outside the
    // background. A portrait on a white backdrop has many more shades.
    let repeated = 0;
    for (let i = 0; i < counts.length; i++) {
      if (i !== dominant && counts[i] > w * h * 0.002) repeated += counts[i];
    }
    const foreground = w * h - best;
    const drawing = flat && (foreground < w * h * 0.09 || repeated > foreground * 0.74);
    return { r, g, b, y: luma(r, g, b), flat, clear, drawing };
  }

  // Bound work by the long side, even for extremely wide or tall inputs.
  // A single pass writes a packed raster, with no retained object per cell.
  function ascii() {
    glyphs ??= makeGlyphs();
    const size = 420 + levels.ascii * 13;
    const scale = size / Math.max(source.width, source.height);
    const cols = Math.max(1, Math.round(source.width * scale / CW));
    const rows = Math.max(1, Math.round(source.height * scale / CH));
    const sample = document.createElement("canvas");
    sample.width = cols;
    sample.height = rows;
    const s = sample.getContext("2d", { willReadFrequently: true });
    s.imageSmoothingQuality = "high";
    s.drawImage(source, 0, 0, cols, rows);
    const p = s.getImageData(0, 0, cols, rows).data;
    sample.width = 0;
    const lum = new Uint8Array(cols * rows);
    const hist = new Uint32Array(256);
    let n = 0;
    for (let j = 0; j < lum.length; j++) {
      const i = j * 4;
      const y = luma(p[i], p[i + 1], p[i + 2]);
      lum[j] = y;
      if (p[i + 3] >= 128) { hist[y]++; n++; }
    }
    let lo = 0, hi = 255, count = 0;
    while (lo < 60 && (count += hist[lo]) < n * 0.02) lo++;
    count = 0;
    while (hi > 140 && (count += hist[hi]) < n * 0.02) hi--;
    // Dark ink on a plain white page needs the opposite ramp to a dark UI.
    const inverse = bg.clear ? hi === 140 : bg.flat && bg.drawing ? bg.y > 145 : paper;
    const floor = bg.flat && !bg.clear && bg.y < 65 ? Math.max(lo, bg.y + 2) : lo;
    const range = Math.max(64, hi - floor);
    const w = cols * CW, h = rows * CH;
    const out = ctx.createImageData(w, h);
    const pixels = out.data;
    const br = paper ? 250 : 6, bgGreen = paper ? 249 : 7, bb = paper ? 245 : 9;
    hair = [];
    const face = settings.face;
    const motionMask = playing ? new Uint8Array(cols * rows) : null;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const j = y * cols + x, i = 4 * j, v = lum[j];
        const mean = ((x ? lum[j - 1] : v) + (x + 1 < cols ? lum[j + 1] : v) +
          (y ? lum[j - cols] : v) + (y + 1 < rows ? lum[j + cols] : v)) / 4;
        const value = clamp((v + 0.68 * (v - mean) - floor) / range, 0, 1);
        let tone = inverse ? 1 - value : value;
        if (bg.flat && !bg.clear && Math.max(Math.abs(bg.r - p[i]), Math.abs(bg.g - p[i + 1]),
            Math.abs(bg.b - p[i + 2])) <= 7) continue;
        if (bg.clear) tone = 0.26 + 0.74 * tone;
        else if (bg.flat && !bg.drawing) tone = 0.12 + 0.88 * tone;
        tone *= p[i + 3] / 255;
        if (tone < 0.035) continue;
        const glyph = glyphs[Math.round(Math.sqrt(tone) * (glyphs.length - 1))];
        const strength = (0.17 + 0.83 * tone ** 0.78);
        const light = paper ? -225 * strength : 260 * strength;
        const red = light + (p[i] - v) * 0.88;
        const green = light + (p[i + 1] - v) * 0.88;
        const blue = light + (p[i + 2] - v) * 0.88;
        // A faint wash between strokes keeps facial midtones recognizable
        // when the browser fits the character grid to a small screen.
        const wash = tone * 0.37;
        let k = 0, dst = (y * CH * w + x * CW) * 4;
        for (let r = 0; r < CH; r++, dst += (w - CW) * 4) {
          for (let c = 0; c < CW; c++, dst += 4) {
            const a = wash + (1 - wash) * glyph.alpha[k++] / 255;
            pixels[dst] = br + red * a;
            pixels[dst + 1] = bgGreen + green * a;
            pixels[dst + 2] = bb + blue * a;
            pixels[dst + 3] = 255;
          }
        }
        if (motionMask && face && v < 100 && y / rows < face.y + face.h &&
            ((x / cols - face.x) / face.w) ** 2 + ((y / rows - face.y) / face.h) ** 2 > 1 &&
            !(settings.body || []).some(poly => inside(x / cols, y / rows, poly))) {
          motionMask[j] = 1;
        }
      }
    }
    if (motionMask) collectStrands(motionMask, cols, rows);
    resize(w, h);
    ctx.putImageData(out, 0, 0);
    // Transparent cells become the theme background in the PNG as well.
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = background();
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
  }

  // Preserve thin strokes at source resolution. For a uniform background
  // measure colour distance (including isoluminant coloured wires). For
  // photos combine local contours with a small amount of tonal shading.
  function diagram() {
    const w = source.width, h = source.height;
    const out = input.getImageData(0, 0, w, h);
    const p = out.data;
    const useAlpha = bg.clear && bg.drawing;
    const useColor = bg.flat && !bg.clear && bg.drawing;
    const lum = useAlpha || useColor ? null : new Uint8Array(w * h);
    if (lum) {
      for (let j = 0, i = 0; j < lum.length; j++, i += 4) {
        lum[j] = luma(p[i], p[i + 1], p[i + 2]);
      }
    }
    const gain = 0.85 + levels.diagram * 0.029;
    const sign = paper ? -1 : 1;
    for (let j = 0, i = 0; j < w * h; j++, i += 4) {
      let ink;
      if (useAlpha) {
        ink = p[i + 3];
      } else if (useColor) {
        const distance = Math.max(Math.abs(p[i] - bg.r), Math.abs(p[i + 1] - bg.g), Math.abs(p[i + 2] - bg.b));
        const tone = Math.abs(luma(p[i], p[i + 1], p[i + 2]) - bg.y);
        ink = 0.5 * (tone + distance);
      } else {
        const left = j % w ? j - 1 : j, top = j >= w ? j - w : j;
        const right = (j + 1) % w ? j + 1 : j, bottom = j + w < lum.length ? j + w : j;
        const edge = Math.abs(lum[right] - lum[left]) + Math.abs(lum[bottom] - lum[top]);
        ink = edge * 0.82 + (255 - lum[j]) * 0.18;
      }
      // Compress strong tones gently to keep text legible inside filled boxes.
      const scaled = Math.max(0, (ink - 7) * gain);
      const contrast = scaled < 155 ? scaled : 155 + (scaled - 155) * 0.2;
      const v = sign * Math.min(234, contrast) * (useAlpha ? 1 : p[i + 3] / 255);
      p[i] = (paper ? 250 : 6) + v;
      p[i + 1] = (paper ? 249 : 7) + v;
      p[i + 2] = (paper ? 245 : 9) + v;
      p[i + 3] = 255;
    }
    resize(w, h);
    ctx.putImageData(out, 0, 0);
  }

  function resize(w, h) {
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  }

  // Animation uses a cached raster. Only the moving regions need extra
  // draws. No per-frame character layout, blur, grain or pixel readback.
  function inside(x, y, poly) {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [a, b] = poly[i], [c, d] = poly[j];
      if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) hit = !hit;
    }
    return hit;
  }

  function collectStrands(mask, cols, rows) {
    for (let x = 0; x < cols; x += 3) {
      let start = 0;
      for (let y = 0; y <= rows; y++) {
        if (mask[y * cols + x]) continue;
        if (y - start >= 3) hair.push({ x: x * CW, y: start * CH, h: (y - start) * CH });
        start = y + 1;
      }
    }
  }

  function drawEyes(t, w, h) {
    const phase = (t + 1) % 4.5;
    const blink = phase < 0.3 ? Math.sin(phase * Math.PI / 0.3) : 0;
    for (const e of settings.eyes || []) {
      const x = e.x * w, y = e.y * h;
      const rx = e.w * w / 2, ry = Math.max(2, e.h * h / 2);
      const dx = clamp((pointer.x - e.x) * 0.6, -0.25, 0.25) * rx;
      const dy = clamp((pointer.y - e.y) * 0.5, -0.24, 0.24) * ry;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.clip();
      const top = y - ry;
      ctx.drawImage(base, x - rx - dx, top - dy, 2 * rx, 2 * ry, x - rx, top, 2 * rx, 2 * ry);
      if (blink > 0) {
        ctx.drawImage(base, x - rx, Math.max(0, top - ry), 2 * rx, ry,
          x - rx, top, 2 * rx, 2 * ry * blink);
        ctx.fillStyle = background();
        ctx.fillRect(x - rx, top + 1.8 * ry * blink, 2 * rx, 2);
      }
      ctx.restore();
    }
  }

  function drawEffects(t, w, h) {
    const ink = paper ? "10,35,30" : "225,255,246";
    if (ripple) {
      const age = (performance.now() - ripple.time) / 1000;
      if (age >= 1) ripple = null;
      else {
        const x = ripple.x * w, y = ripple.y * h;
        const radius = Math.max(w, h) * (0.04 + age * 0.6);
        const g = ctx.createRadialGradient(x, y, radius * 0.74, x, y, radius);
        g.addColorStop(0, 'rgba(' + ink + ',0)');
        g.addColorStop(0.65, 'rgba(' + ink + ',' + (0.16 * (1 - age)) + ')');
        g.addColorStop(1, 'rgba(' + ink + ',0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
    }
    for (const [i, line] of (settings.fingers || []).entries()) {
      const k = ((t * 0.6 + 2 - i * 0.16) % 2) * (line.length - 1);
      if (k < 0 || k >= line.length - 1) continue;
      const [ax, ay] = line[Math.floor(k)], [bx, by] = line[Math.floor(k) + 1];
      const x = (ax + (bx - ax) * (k % 1)) * w, y = (ay + (by - ay) * (k % 1)) * h;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 18);
      g.addColorStop(0, 'rgba(' + ink + ',0.5)');
      g.addColorStop(1, 'rgba(' + ink + ',0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 18, y - 18, 36, 36);
    }
  }

  function frame(now) {
    if (!base || document.hidden || $("sharing").open) return;
    const w = canvas.width, h = canvas.height;
    const t = (now - started) / 1000;
    const split = Math.floor(h * 0.55);
    const lift = Math.round((1 - Math.cos(t * 1.25)) * h * 0.002);
    ctx.save();
    if (reveal && t < 0.85) {
      ctx.fillStyle = background();
      ctx.fillRect(0, 0, w, h);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, Math.hypot(w, h) * t / 1.7, 0, 2 * Math.PI);
      ctx.clip();
    }
    ctx.drawImage(base, 0, 0, w, split, 0, 0, w, split);
    ctx.drawImage(base, 0, split, w, h - split, 0, split, w, h - split, h - split - lift);
    ctx.fillStyle = background();
    ctx.fillRect(0, h - lift, w, lift);
    const wind = settings.wind || { x: 1, y: -0.2 };
    for (const strand of hair) {
      const { x, y, h: len } = strand;
      const gust = Math.sin(t * 1.3 + x * 0.014 + y * 0.003) * 2.4;
      ctx.drawImage(base, x, y, CW, len, x + Math.round(gust * wind.x), y + Math.round(gust * wind.y), CW, len);
    }
    drawEyes(t, w, h);
    drawEffects(t, w, h);
    ctx.restore();
    // Sleep between frames instead of polling the display at 60–144 Hz.
    timer = setTimeout(() => { frameId = requestAnimationFrame(frame); }, 50);
  }

  function unschedule() {
    clearTimeout(timer);
    cancelAnimationFrame(frameId);
  }

  function releaseBase() {
    unschedule();
    if (base) base.width = 0;
    base = null;
    hair = [];
    ripple = null;
  }
  document.addEventListener("visibilitychange", () => {
    unschedule();
    if (base && !document.hidden && !$("sharing").open) frameId = requestAnimationFrame(frame);
  });

  function updateControls() {
    $("stage").hidden = !ready;
    $("welcome").hidden = ready;
    $("actions").hidden = $("controls").hidden = !ready;
    $("stage").style.background = mode === "original" && bg?.clear ? "#91979c" : background();
    canvas.classList.toggle("setting", !!calibration);
    for (const btn of modes) btn.setAttribute("aria-pressed", btn.dataset.mode === mode);
    $("tools").hidden = $("adjust").hidden = mode === "original";
    $("level").textContent = mode === "ascii" ? "Detail" : "Contrast";
    $("amount").value = levels[mode] ?? 50;
    $("animate").hidden = mode !== "ascii";
    $("animate").textContent = playing ? "Pause" : "Animate";
    $("animate").setAttribute("aria-pressed", playing);
    $("eyes").hidden = !playing && !calibration;
    $("eyes").textContent = calibration ? "Cancel" : "Set eyes";
    $("save").disabled = !!calibration;
    $("share").disabled = !!calibration || debug;
    $("history").hidden = ready || !sharing.hasLinks();
    $("toast").classList.toggle("guidance", !!calibration);
  }

  function render() {
    clearTimeout(rebuildTimer);
    rebuildTimer = 0;
    releaseBase();
    updateControls();
    if (!ready) return;
    if (mode === "original" || calibration || debug) {
      resize(source.width, source.height);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, 0, 0);
      if (calibration || debug) guides();
    } else if (mode === "diagram") {
      diagram();
    } else {
      ascii();
      if (playing) {
        base = document.createElement("canvas");
        base.width = canvas.width;
        base.height = canvas.height;
        base.getContext("2d").drawImage(canvas, 0, 0);
        frameId = requestAnimationFrame(frame);
      }
    }
  }

  function toggleAnimation(replay = false) {
    if (mode !== "ascii" || !ready) return;
    calibration = null;
    debug = false;
    notice("");
    playing = replay || !playing;
    started = performance.now();
    reveal = replay && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    render();
  }

  // Coordinates include the letterboxing introduced by object-fit: contain.
  function locationOf(e) {
    const box = canvas.getBoundingClientRect();
    const scale = Math.min(box.width / canvas.width, box.height / canvas.height);
    const x = (e.clientX - box.left - box.width / 2) / (scale * canvas.width) + 0.5;
    const y = (e.clientY - box.top - box.height / 2) / (scale * canvas.height) + 0.5;
    return x >= 0 && y >= 0 && x <= 1 && y <= 1 ? { x, y } : null;
  }

  function guides() {
    const w = canvas.width, h = canvas.height;
    ctx.strokeStyle = "#23ffc1";
    ctx.lineWidth = Math.max(1, Math.max(w, h) / 450);
    ctx.beginPath();
    if (calibration) {
      for (const { x, y } of calibration) {
        ctx.moveTo(x * w + 2 * ctx.lineWidth, y * h);
        ctx.arc(x * w, y * h, 2 * ctx.lineWidth, 0, 2 * Math.PI);
      }
    } else {
      for (const e of [settings.face, ...(settings.eyes || [])]) {
        if (!e) continue;
        const factor = e === settings.face ? 1 : 0.5;
        ctx.moveTo((e.x + e.w * factor) * w, e.y * h);
        ctx.ellipse(e.x * w, e.y * h, e.w * w * factor, e.h * h * factor, 0, 0, 2 * Math.PI);
      }
      for (const poly of [...(settings.body || []), settings.hand || [], ...(settings.fingers || [])]) {
        poly.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](x * w, y * h));
      }
    }
    ctx.stroke();
  }

  function calibrate() {
    if (!ready || mode !== "ascii") return;
    debug = false;
    calibration = calibration ? null : [];
    notice(calibration ? "1 of 3 · Click the eye on the left of the image" : "", 0);
    render();
  }

  function markEye(pt) {
    if (calibration.length === 1 && pt.x <= calibration[0].x + 0.01) {
      notice("Choose the eye to the right of the first one.", 0);
      return;
    }
    if (calibration.length === 2 && pt.y <= Math.max(calibration[0].y, calibration[1].y)) {
      notice("Choose a point on the chin below the eyes.", 0);
      return;
    }
    calibration.push(pt);
    if (calibration.length < 3) {
      notice(calibration.length === 1 ? "2 of 3 · Click the eye on the right" : "3 of 3 · Click the bottom of the chin", 0);
      render();
      return;
    }
    const [a, b, chin] = calibration;
    const dx = b.x - a.x, y = (a.y + b.y) / 2;
    settings.eyes = [a, b].map(p => ({ ...p, w: 0.45 * dx, h: 0.19 * dx * source.width / source.height }));
    settings.face = { x: (a.x + b.x) / 2, y: y + (chin.y - y) / 4, w: dx, h: (chin.y - y) * 0.83 };
    calibration = null;
    toggleAnimation(true);
    notice("Eye tracking is on. Press D to check the guides.");
  }

  // Keep only one bounded working image. Object URLs avoid base64 copies.
  // Queue just the latest request so drops cannot start concurrent decodes.
  async function load(file) {
    if (!file || $("sharing").open) return;
    if (typeof file !== "string" && !file.type.startsWith("image/")) {
      notice("Choose an image file such as a JPG or PNG.");
      return;
    }
    if (loading) { pending = file; return; }
    $("share").disabled = true;
    loading = true;
    const embedded = typeof file === "string";
    const url = embedded ? file : URL.createObjectURL(file);
    const img = new Image();
    img.decoding = "async";
    let bitmap;
    const loadingMessage = setTimeout(() => notice("Opening image…", 0), 240);
    try {
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = url;
      });
      if (pending) return;
      const w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h) throw new Error("No pixels");
      const ratio = Math.min(1, 2560 / Math.max(w, h), Math.sqrt(2100000 / (w * h)));
      const width = Math.max(1, Math.floor(w * ratio)), height = Math.max(1, Math.floor(h * ratio));
      if (ratio < 1 && window.createImageBitmap && !embedded) {
        try {
          bitmap = await createImageBitmap(file, { resizeWidth: width, resizeHeight: height, resizeQuality: "medium" });
        } catch { /* Canvas handles browsers without bitmap resizing. */ }
      }
      if (pending) return;
      releaseBase();
      source.width = width;
      source.height = height;
      input.imageSmoothingQuality = "high";
      input.drawImage(bitmap || img, 0, 0, width, height);
      imageName = embedded ? "portrait" : file.name.replace(/\.[^.]+$/, "");
      settings = embedded ? { ...window.PORTRAIT_SETTINGS } : { wind: window.PORTRAIT_SETTINGS?.wind };
      ready = true;
      debug = playing = false;
      calibration = null;
      bg = analyze();
      mode = bg.drawing && !embedded ? "diagram" : "ascii";
      notice("");
      render();
    } catch {
      notice("Couldn’t open that image. Try a PNG, JPG or WebP.");
    } finally {
      clearTimeout(loadingMessage);
      bitmap?.close();
      img.removeAttribute("src");
      if (!embedded) URL.revokeObjectURL(url);
      loading = false;
      $("share").disabled = !!calibration || debug;
      if (pending) {
        const next = pending;
        pending = null;
        load(next);
      }
    }
  }

  function save() {
    if (!ready || calibration) return;
    if (rebuildTimer) render();
    const name = imageName + "-" + (debug ? "guides" : mode) + ".png";
    canvas.toBlob(blob => {
      if (!blob) { notice("Couldn’t create a PNG."); return; }
      const a = document.createElement("a");
      a.download = name;
      a.href = URL.createObjectURL(blob);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    }, "image/png");
  }

  $("choose").onclick = $("open").onclick = () => $("picker").click();
  $("picker").onchange = e => {
    load(e.target.files[0]);
    e.target.value = "";
  };
  window.addEventListener("paste", e => load(e.clipboardData?.files[0]));
  window.addEventListener("dragover", e => {
    e.preventDefault();
    document.body.classList.add("drag");
  });
  window.addEventListener("dragleave", e => {
    if (!e.relatedTarget) document.body.classList.remove("drag");
  });
  window.addEventListener("drop", e => {
    e.preventDefault();
    document.body.classList.remove("drag");
    load(e.dataTransfer.files[0]);
  });
  for (const btn of modes) btn.onclick = () => {
    calibration = null;
    debug = playing = false;
    mode = btn.dataset.mode;
    notice("");
    render();
  };
  $("amount").oninput = e => {
    levels[mode] = Number(e.target.value);
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(render, 95);
  };
  $("theme").onclick = () => {
    paper = !paper;
    try { localStorage.setItem("ascii-theme", paper ? "paper" : "dark"); } catch {}
    render();
  };
  $("animate").onclick = () => toggleAnimation();
  const sharing = window.imageSharing({ source, canvas, pause: unschedule, resume() {
    updateControls();
    if (base && !document.hidden && !$("sharing").open) frameId = requestAnimationFrame(frame);
  } });
  $("history").hidden = !sharing.hasLinks();
  $("share").onclick = () => {
    if (loading) return;
    if (rebuildTimer) render();
    sharing.start(mode);
  };
  $("save").onclick = save;
  $("eyes").onclick = calibrate;
  $("toast").onclick = e => { if (!calibration && e.target === $("toast")) notice(""); };
  canvas.addEventListener("pointermove", e => {
    if (base) Object.assign(pointer, locationOf(e));
  });
  canvas.addEventListener("pointerdown", e => {
    const pt = locationOf(e);
    if (!pt) return;
    if (calibration) markEye(pt);
    else if (base) ripple = { ...pt, time: performance.now() };
  });
  document.addEventListener("keydown", e => {
    if ($("sharing").open || !ready || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key.toLowerCase()) {
      case "c": calibrate(); break;
      case "escape": if (calibration) calibrate(); else notice(""); break;
      case "s": save(); break;
      case "t": $("theme").click(); break;
      case "r": toggleAnimation(true); break;
      case "d":
        if (mode === "ascii" && !calibration) {
          debug = !debug;
          render();
          notice(debug ? "Original with guides · Press D to return to ASCII" : "", 0);
          if (debug && settings.eyes) {
            const details = document.createElement("pre");
            details.textContent = JSON.stringify({ eyes: settings.eyes, face: settings.face },
              (_, v) => typeof v === "number" ? Math.round(v * 1000) / 1000 : v);
            $("toast").appendChild(details);
          }
        }
        break;
      case " ":
        if (!e.target.closest("button,input")) { e.preventDefault(); toggleAnimation(); }
        break;
    }
  });

  // Static text illustration. No animation loop on the start screen.
  function landscape() {
    let art = "";
    for (let y = 0; y < 16; y++) {
      let sun = false;
      for (let x = 0; x < 90; x++) {
        const peak = 3 + Math.abs(x - 34) * 0.31 + Math.sin(x * 0.83) * 0.55;
        const ridge = 7 + Math.abs(x - 64) * 0.26 + Math.sin(x * 0.71) * 0.72;
        const height = Math.min(peak, ridge);
        const disc = (x - 59) ** 2 + ((y - 5) * 1.65) ** 2 < 57 && y < height;
        if (sun !== disc) { art += disc ? "<span>" : "</span>"; sun = disc; }
        const noise = Math.sin(x * 23 + y * 17) ** 2;
        if (disc) art += y < 5 ? "@" : "=";
        else if (y >= height) {
          const shade = (peak < ridge ? x < 34 : x < 64) ? 0.85 : 0.49;
          const v = shade * (1 - (y - height) / 15) * (0.54 + noise * 0.65);
          art += " .:+=x#%@"[clamp(Math.floor(v * 9), 0, 8)];
        } else art += noise > 0.999 && y > 0 ? "+" : " ";
      }
      if (sun) art += "</span>";
      art += "\n";
    }
    $("landscape").innerHTML = art;
  }

  landscape();
  if (window.PORTRAIT_SRC) load(window.PORTRAIT_SRC);
})();
