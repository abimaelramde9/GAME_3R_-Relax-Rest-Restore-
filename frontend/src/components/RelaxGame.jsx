import React, { useRef, useEffect, useState, useCallback } from 'react';

class Bubble {
  constructor(canvasWidth, canvasHeight) {
    this.canvasWidth = canvasWidth;
    this.canvasHeight = canvasHeight;
    this.reset();
  }

  reset() {
    this.x = Math.random() * this.canvasWidth;
    this.y = this.canvasHeight + 60;
    this.r = 16 + Math.random() * 36;
    this.speed = 40 + Math.random() * 80; // Plus rapide
    this.hue = Math.random() * 360;
    this.alpha = 0.65;
    this.wobble = Math.random() * Math.PI * 2;
  }

  update(dt) {
    this.y -= this.speed * dt;
    this.x += Math.sin((performance.now() / 1000) + this.wobble) * 15 * dt;
    if (this.y + this.r < -20) {
      this.reset();
    }
  }

  draw(ctx) {
    const grad = ctx.createRadialGradient(
      this.x - this.r * 0.3,
      this.y - this.r * 0.3,
      this.r * 0.1,
      this.x,
      this.y,
      this.r
    );
    grad.addColorStop(0, `hsla(${this.hue},70%,80%,${this.alpha})`);
    grad.addColorStop(1, `hsla(${this.hue},70%,60%,${this.alpha * 0.6})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
    ctx.fill();
    // highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.x - this.r * 0.25, this.y - this.r * 0.25, this.r * 0.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  hit(px, py) {
    const dx = px - this.x;
    const dy = py - this.y;
    return dx * dx + dy * dy <= this.r * this.r;
  }
}

const RelaxGame = () => {
  const canvasRef = useRef(null);
  const bubblesRef = useRef([]);
  const audioContextRef = useRef(null);
  const gainPopRef = useRef(null);
  const gainAmbientRef = useRef(null);
  const ambientOscRef = useRef(null);
  const lastTimeRef = useRef(0);
  const breathTRef = useRef(0);
  const breathPhaseRef = useRef(0);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [ambientEnabled, setAmbientEnabled] = useState(false);
  const [volume, setVolume] = useState(0.4);
  const [breathMode, setBreathMode] = useState('off');
  const [currentPhase, setCurrentPhase] = useState(null);
  const [breathProgress, setBreathProgress] = useState(0);
  const [breathCircleScale, setBreathCircleScale] = useState(0);

  const ensureAudio = useCallback(() => {
    if (audioContextRef.current) return;
    const actx = new (window.AudioContext || window.webkitAudioContext)();
    audioContextRef.current = actx;

    const gainPop = actx.createGain();
    gainPop.gain.value = volume;
    gainPop.connect(actx.destination);
    gainPopRef.current = gainPop;

    const gainAmbient = actx.createGain();
    gainAmbient.gain.value = 0.0;
    gainAmbient.connect(actx.destination);
    gainAmbientRef.current = gainAmbient;

    const ambientOsc = actx.createOscillator();
    ambientOsc.type = 'sine';
    ambientOsc.frequency.value = 174;
    ambientOsc.connect(gainAmbient);
    ambientOsc.start();
    ambientOscRef.current = ambientOsc;
  }, [volume]);

  const popSound = useCallback(() => {
    if (!soundEnabled) return;
    ensureAudio();
    const actx = audioContextRef.current;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(600, actx.currentTime);
    o.frequency.exponentialRampToValueAtTime(1200, actx.currentTime + 0.08);
    g.gain.value = volume;
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.12);
    o.connect(g);
    g.connect(actx.destination);
    o.start();
    o.stop(actx.currentTime + 0.13);
  }, [soundEnabled, volume, ensureAudio]);

  const toggleAmbient = useCallback((on) => {
    ensureAudio();
    const actx = audioContextRef.current;
    const gainAmbient = gainAmbientRef.current;
    const ambientOsc = ambientOscRef.current;
    
    gainAmbient.gain.cancelScheduledValues(actx.currentTime);
    gainAmbient.gain.linearRampToValueAtTime(
      on ? volume * 0.5 : 0.0,
      actx.currentTime + 0.3
    );
    
    if (on) {
      const t0 = actx.currentTime;
      ambientOsc.frequency.cancelScheduledValues(t0);
      ambientOsc.frequency.setValueAtTime(174, t0);
      ambientOsc.frequency.linearRampToValueAtTime(196, t0 + 8);
      ambientOsc.frequency.linearRampToValueAtTime(174, t0 + 16);
    }
  }, [volume, ensureAudio]);

  useEffect(() => {
    toggleAmbient(ambientEnabled);
  }, [ambientEnabled, toggleAmbient]);

  useEffect(() => {
    if (gainPopRef.current) {
      gainPopRef.current.gain.value = volume;
    }
    if (gainAmbientRef.current && ambientEnabled) {
      gainAmbientRef.current.gain.value = volume * 0.5;
    }
  }, [volume, ambientEnabled]);

  const initBubbles = useCallback((width, height) => {
    return Array.from({ length: 28 }, () => new Bubble(width, height));
  }, []);

  const moreBubbles = useCallback((n = 10) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    for (let i = 0; i < n; i++) {
      bubblesRef.current.push(new Bubble(canvas.width, canvas.height));
    }
  }, []);

  const clearBubbles = useCallback(() => {
    bubblesRef.current = [];
  }, []);

  const handleSpaceKey = useCallback((e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      moreBubbles(8);
    }
  }, [moreBubbles]);

  useEffect(() => {
    window.addEventListener('keydown', handleSpaceKey);
    return () => window.removeEventListener('keydown', handleSpaceKey);
  }, [handleSpaceKey]);

  const breathing = useCallback((dt) => {
    if (breathMode === 'off') return { phase: null, progress: 0, scale: 0 };
    
    const modes = {
      '4-4-4': [4, 4, 4],
      '4-7-8': [4, 7, 8],
      '5-5': [5, 0, 5],
    };
    
    const [inh, hold, ex] = modes[breathMode];
    const phases = hold > 0 ? ['Inspire', 'Garde', 'Expire'] : ['Inspire', 'Expire'];
    const times = hold > 0 ? [inh, hold, ex] : [inh, ex];
    
    breathTRef.current += dt;
    if (breathTRef.current >= times[breathPhaseRef.current]) {
      breathTRef.current = 0;
      breathPhaseRef.current = (breathPhaseRef.current + 1) % times.length;
    }
    
    const progress = breathTRef.current / times[breathPhaseRef.current];
    let scale = 0;
    
    // Animation du cercle de respiration
    if (phases[breathPhaseRef.current] === 'Inspire') {
      scale = progress; // Grandit de 0 à 1
    } else if (phases[breathPhaseRef.current] === 'Garde') {
      scale = 1; // Reste à 1
    } else if (phases[breathPhaseRef.current] === 'Expire') {
      scale = 1 - progress; // Diminue de 1 à 0
    }
    
    return { phase: phases[breathPhaseRef.current], progress, scale };
  }, [breathMode]);

  useEffect(() => {
    breathTRef.current = 0;
    breathPhaseRef.current = 0;
  }, [breathMode]);

  const popAt = useCallback((x, y) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    for (const b of bubblesRef.current) {
      if (b.hit(x, y)) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 1.35, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 3;
        ctx.stroke();
        popSound();
        b.reset();
        break;
      }
    }
  }, [popSound]);

  const handleCanvasClick = useCallback((e) => {
    ensureAudio();
    popAt(e.clientX, e.clientY);
  }, [popAt, ensureAudio]);

  const handleCanvasTouch = useCallback((e) => {
    ensureAudio();
    for (const t of e.touches) {
      popAt(t.clientX, t.clientY);
    }
  }, [popAt, ensureAudio]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      bubblesRef.current = initBubbles(canvas.width, canvas.height);
    };

    resize();
    window.addEventListener('resize', resize);

    const loop = (t) => {
      const dt = Math.min(0.05, (t - lastTimeRef.current) / 1000);
      lastTimeRef.current = t;

      bubblesRef.current.forEach(b => b.update(dt));
      const breathData = breathing(dt);
      setCurrentPhase(breathData.phase);
      setBreathProgress(breathData.progress);
      setBreathCircleScale(breathData.scale);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      bubblesRef.current.forEach(b => b.draw(ctx));

      // Dessiner le cercle de respiration au centre
      if (breathData.phase) {
        const centerX = canvas.width / 2;
        const centerY = canvas.height / 2;
        const baseRadius = 80;
        const currentRadius = baseRadius + (breathData.scale * 60);
        
        // Cercle extérieur avec gradient
        const gradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, currentRadius);
        gradient.addColorStop(0, 'rgba(110, 168, 255, 0.3)');
        gradient.addColorStop(0.7, 'rgba(110, 168, 255, 0.15)');
        gradient.addColorStop(1, 'rgba(110, 168, 255, 0)');
        
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(centerX, centerY, currentRadius, 0, Math.PI * 2);
        ctx.fill();
        
        // Cercle intérieur
        ctx.strokeStyle = 'rgba(110, 168, 255, 0.5)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(centerX, centerY, currentRadius * 0.85, 0, Math.PI * 2);
        ctx.stroke();
        
        // Texte de phase au centre
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = '600 28px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(breathData.phase, centerX, centerY);
        
        // Texte en haut à gauche (petit rappel)
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = '600 20px system-ui';
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillText(breathData.phase, 18, 36);
      }

      requestAnimationFrame(loop);
    };

    requestAnimationFrame(loop);

    return () => {
      window.removeEventListener('resize', resize);
    };
  }, [breathing, initBubbles]);

  return (
    <div className="relax-game">
      <div className="ui" role="group" aria-label="Contrôles">
        <button id="spawn" className="primary" onClick={() => moreBubbles(10)}>
          Plus de bulles
        </button>
        <button id="clear" onClick={clearBubbles}>
          Nettoyer
        </button>
        <select
          id="breath"
          aria-label="Mode respiration"
          value={breathMode}
          onChange={(e) => setBreathMode(e.target.value)}
        >
          <option value="off">Respiration : Off</option>
          <option value="4-4-4">Carrée 4‑4‑4</option>
          <option value="4-7-8">4‑7‑8</option>
          <option value="5-5">Cohérence 5‑5</option>
        </select>
        <label>
          Son{' '}
          <input
            id="sound"
            type="checkbox"
            checked={soundEnabled}
            onChange={(e) => setSoundEnabled(e.target.checked)}
          />
        </label>
        <label>
          Ambiance{' '}
          <input
            id="ambient"
            type="checkbox"
            checked={ambientEnabled}
            onChange={(e) => setAmbientEnabled(e.target.checked)}
          />
        </label>
        <label>
          Volume{' '}
          <input
            id="vol"
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
          />
        </label>
      </div>
      <div id="hint">
        🌸 Clique / touche les bulles pour les éclater • Tape Espace pour faire apparaître des bulles
      </div>
      <canvas
        ref={canvasRef}
        id="cvs"
        aria-label="Scène relaxante avec bulles"
        onClick={handleCanvasClick}
        onTouchStart={handleCanvasTouch}
      />
    </div>
  );
};

export default RelaxGame;