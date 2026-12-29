// Live Voice Recorder using Web Speech API (STT) + Web Audio API (waveform & pause metrics).

export function createVoiceRecorder({ canvas, onTranscript, onStatus, onMetrics }) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let mediaStream = null;
  let audioCtx = null;
  let analyser = null;
  let rafId = null;
  let timerId = null;
  let active = false;
  let startTime = 0;
  let pauseCount = 0;
  let lastSpeechTs = 0;
  let finalText = "";

  function drawIdle() {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--border-strong") || "#94a3b8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
  }

  function animateWave() {
    if (!active || !analyser || !canvas) return;
    const ctx = canvas.getContext("2d");
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bars = 28;
    const step = Math.floor(data.length / bars);
    const barW = Math.max(3, w / bars - 3);
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#4f46e5";

    let energy = 0;
    for (let i = 0; i < bars; i++) {
      const val = data[i * step] || 0;
      energy += val;
      const barH = Math.max(4, (val / 255) * (h - 4));
      const x = i * (barW + 3);
      const y = (h - barH) / 2;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, y, barW, barH, 3) : ctx.rect(x, y, barW, barH);
      ctx.fill();
    }
    const avgEnergy = energy / bars;
    const now = Date.now();
    if (avgEnergy > 18) {
      if (lastSpeechTs && now - lastSpeechTs > 1800) {
        pauseCount += 1;
      }
      lastSpeechTs = now;
    }

    rafId = requestAnimationFrame(animateWave);
  }

  async function start(existingText = "") {
    if (active) return true;
    finalText = existingText ? existingText.trim() + " " : "";
    pauseCount = 0;
    startTime = Date.now();
    lastSpeechTs = startTime;
    active = true;

    // Optional live audio waveform
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const src = audioCtx.createMediaStreamSource(mediaStream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        src.connect(analyser);
        animateWave();
      }
    } catch {
      drawIdle();
    }

    if (SpeechRec) {
      recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-US";
      recognition.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalText += piece.trim() + " ";
          } else {
            interim += piece;
          }
        }
        onTranscript?.((finalText + interim).trim(), true);
      };
      recognition.onerror = () => {
        onStatus?.("Mic recognition interrupted — you can keep typing or retry.");
      };
      recognition.onend = () => {
        if (active) {
          try { recognition.start(); } catch { /* ignore */ }
        }
      };
      try {
        recognition.start();
        onStatus?.("Listening live… speak clearly at a natural pace.");
      } catch {
        onStatus?.("Could not start speech recognition. Type your answer instead.");
      }
    } else {
      onStatus?.("Voice waveform active, but Speech-to-Text needs Chrome or Edge. Type your answer below.");
    }

    timerId = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      const words = finalText.trim() ? finalText.trim().split(/\s+/).length : 0;
      const wpm = elapsed > 4 ? Math.round((words / elapsed) * 60) : 0;
      onMetrics?.({ elapsed, pauseCount, wpm });
    }, 500);

    return true;
  }

  function stop() {
    const elapsed = startTime ? Math.max(1, Math.floor((Date.now() - startTime) / 1000)) : 0;
    active = false;
    if (timerId) { clearInterval(timerId); timerId = null; }
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (recognition) {
      recognition.onend = null;
      try { recognition.stop(); } catch { /* ignore */ }
      recognition = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch { /* ignore */ }
      audioCtx = null;
    }
    analyser = null;
    drawIdle();
    onStatus?.("Recording stopped. Review transcript or analyze now.");
    return { elapsed, pauseCount };
  }

  drawIdle();
  return {
    supported: Boolean(SpeechRec),
    isActive: () => active,
    start,
    stop,
  };
}
