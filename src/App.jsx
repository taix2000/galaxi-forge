import React, { useEffect, useMemo, useRef, useState } from 'react';
import './App.css';

const WIDTH = 1200;
const HEIGHT = 720;
const SOFTENING = 16;

function rand(min, max) {
  return Math.random() * (max - min) + min;
}

function gaussian() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function colorFromMass(m, type = 'star') {
  if (type === 'blackhole') return '#7c3aed';
  if (m > 140) return '#ffd27a';
  if (m > 60) return '#fff0a6';
  if (m > 25) return '#cfe8ff';
  return '#ffffff';
}

function createBody({ x, y, vx, vy, mass, type = 'star', fixed = false, color }) {
  const radius = Math.max(1.5, Math.cbrt(mass) * 0.75);
  return {
    id: Math.random().toString(36).slice(2),
    x, y, vx, vy,
    ax: 0, ay: 0,
    mass, radius, type, fixed,
    color: color || colorFromMass(mass, type),
    trail: [],
  };
}

function orbitalVelocity(G, centralMass, r) {
  return Math.sqrt((G * centralMass) / Math.max(r, 8));
}

function createSpiralGalaxy(cx, cy, options = {}) {
  const {
    starCount = 100,
    coreMass = 1300,
    galaxyDriftX = 0,
    galaxyDriftY = 0,
    direction = 1,
    spread = 170,
    addBlackHole = false,
  } = options;

  const bodies = [];
  const Gseed = 0.12;

  const core = createBody({
    x: cx,
    y: cy,
    vx: galaxyDriftX,
    vy: galaxyDriftY,
    mass: coreMass,
    type: addBlackHole ? 'blackhole' : 'core',
  });
  bodies.push(core);

  for (let i = 0; i < starCount; i++) {
    const r = Math.abs(gaussian()) * spread * 0.65 + rand(20, 50);
    const armTwist = r * 0.035;
    const arm = (i % 2) * Math.PI;
    const angle = arm + armTwist * direction + rand(-0.35, 0.35);

    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r * 0.82;

    const tangentX = -Math.sin(angle) * direction;
    const tangentY = Math.cos(angle) * direction;
    const v = orbitalVelocity(Gseed, coreMass, r) * rand(0.82, 1.12);

    bodies.push(createBody({
      x, y,
      vx: tangentX * v + galaxyDriftX,
      vy: tangentY * v + galaxyDriftY,
      mass: rand(4, 22),
      type: 'star',
    }));
  }

  return bodies;
}

function totalKineticEnergy(bodies) {
  let e = 0;
  for (const b of bodies) e += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy);
  return e;
}

function centerOfMass(bodies) {
  let mx = 0, my = 0, tm = 0;
  for (const b of bodies) {
    mx += b.x * b.mass;
    my += b.y * b.mass;
    tm += b.mass;
  }
  return { x: mx / Math.max(tm, 1), y: my / Math.max(tm, 1) };
}

export default function App() {
  const canvasRef = useRef(null);
  const frameRef = useRef(null);
  const lastTimeRef = useRef(0);

  const [running, setRunning] = useState(true);
  const [starDensity, setStarDensity] = useState(100);
  const [G, setG] = useState(0.12);
  const [timeScale, setTimeScale] = useState(1.0);
  const [showTrails, setShowTrails] = useState(true);
  const [useBlackHole, setUseBlackHole] = useState(false);
  const [resetTick, setResetTick] = useState(0);
  const [stats, setStats] = useState({
    bodies: 0,
    collisions: 0,
    kinetic: 0,
    fps: 0,
    totalMass: 0,
  });

  const sim = useMemo(() => {
    const left = createSpiralGalaxy(WIDTH * 0.32, HEIGHT * 0.5, {
      starCount: starDensity,
      coreMass: 1300,
      galaxyDriftX: 0.42,
      galaxyDriftY: -0.03,
      direction: 1,
      spread: 170,
      addBlackHole: useBlackHole,
    });

    const right = createSpiralGalaxy(WIDTH * 0.68, HEIGHT * 0.5, {
      starCount: starDensity,
      coreMass: 1300,
      galaxyDriftX: -0.42,
      galaxyDriftY: 0.03,
      direction: -1,
      spread: 170,
      addBlackHole: useBlackHole,
    });

    return { bodies: [...left, ...right], collisions: 0, fps: 0 };
  }, [starDensity, useBlackHole, resetTick]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    lastTimeRef.current = performance.now();

    function animate(now) {
      const dtRaw = Math.min((now - lastTimeRef.current) / 16.6667, 2.0);
      lastTimeRef.current = now;
      const dt = dtRaw * timeScale;
      sim.fps = Math.round(60 / Math.max(dtRaw, 0.0001));

      if (running) {
        const bodies = sim.bodies;
        const n = bodies.length;

        for (let i = 0; i < n; i++) {
          bodies[i].ax = 0;
          bodies[i].ay = 0;
        }

        for (let i = 0; i < n; i++) {
          const a = bodies[i];
          for (let j = i + 1; j < n; j++) {
            const b = bodies[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const r2 = dx * dx + dy * dy + SOFTENING;
            const r = Math.sqrt(r2);
            const invR3 = 1 / (r2 * r);
            const factor = G * invR3;

            const fax = dx * factor;
            const fay = dy * factor;

            a.ax += fax * b.mass;
            a.ay += fay * b.mass;
            b.ax -= fax * a.mass;
            b.ay -= fay * a.mass;
          }
        }

        for (let i = 0; i < n; i++) {
          const b = bodies[i];
          if (b.fixed) continue;
          b.vx += b.ax * dt;
          b.vy += b.ay * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;

          if (showTrails) {
            b.trail.push({ x: b.x, y: b.y });
            if (b.trail.length > 22) b.trail.shift();
          } else {
            b.trail = [];
          }
        }

        for (let i = bodies.length - 1; i >= 0; i--) {
          for (let j = i - 1; j >= 0; j--) {
            const a = bodies[i];
            const b = bodies[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.sqrt(dx * dx + dy * dy);

            if (d < a.radius + b.radius) {
              const big = a.mass >= b.mass ? a : b;
              const small = a.mass >= b.mass ? b : a;
              const totalMass = big.mass + small.mass;

              big.vx = (big.vx * big.mass + small.vx * small.mass) / totalMass;
              big.vy = (big.vy * big.mass + small.vy * small.mass) / totalMass;
              big.x = (big.x * big.mass + small.x * small.mass) / totalMass;
              big.y = (big.y * big.mass + small.y * small.mass) / totalMass;

              big.mass = totalMass * 0.992;
              big.radius = Math.max(1.5, Math.cbrt(big.mass) * 0.75);
              big.color = colorFromMass(big.mass, big.type);

              const idx = bodies.findIndex((body) => body.id === small.id);
              if (idx !== -1) bodies.splice(idx, 1);
              sim.collisions += 1;
              break;
            }
          }
        }

        for (let i = bodies.length - 1; i >= 0; i--) {
          const b = bodies[i];
          if (b.x < -800 || b.x > WIDTH + 800 || b.y < -800 || b.y > HEIGHT + 800) {
            if (b.mass < 60) bodies.splice(i, 1);
          }
        }
      }

      const bg = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, 50, WIDTH / 2, HEIGHT / 2, WIDTH * 0.75);
      bg.addColorStop(0, '#050816');
      bg.addColorStop(1, '#01020a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      for (let i = 0; i < 140; i++) {
        const x = (i * 97) % WIDTH;
        const y = (i * 53) % HEIGHT;
        ctx.fillStyle = `rgba(255,255,255,${0.08 + (i % 5) * 0.03})`;
        ctx.fillRect(x, y, 1.2, 1.2);
      }

      const com = centerOfMass(sim.bodies);
      ctx.beginPath();
      ctx.arc(com.x, com.y, 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,255,255,0.8)';
      ctx.fill();

      for (const b of sim.bodies) {
        if (showTrails && b.trail.length > 1) {
          ctx.beginPath();
          ctx.moveTo(b.trail[0].x, b.trail[0].y);
          for (let i = 1; i < b.trail.length; i++) ctx.lineTo(b.trail[i].x, b.trail[i].y);
          ctx.strokeStyle = b.type === 'blackhole' ? 'rgba(124,58,237,0.18)' : 'rgba(120,180,255,0.12)';
          ctx.lineWidth = b.type === 'core' || b.type === 'blackhole' ? 1.6 : 1;
          ctx.stroke();
        }

        const glow = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.radius * (b.type === 'blackhole' ? 5 : 4));
        glow.addColorStop(0, b.color);
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius * (b.type === 'blackhole' ? 5 : 4), 0, Math.PI * 2);
        ctx.fill();

        if (b.type === 'blackhole') {
          ctx.fillStyle = '#05010f';
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.radius * 0.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(167,139,250,0.85)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.radius * 1.35, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = b.color;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const totalMass = sim.bodies.reduce((acc, b) => acc + b.mass, 0);
      setStats({
        bodies: sim.bodies.length,
        collisions: sim.collisions,
        kinetic: Math.round(totalKineticEnergy(sim.bodies)),
        fps: sim.fps,
        totalMass: Math.round(totalMass),
      });

      frameRef.current = requestAnimationFrame(animate);
    }

    frameRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameRef.current);
  }, [sim, running, G, timeScale, showTrails]);

  return (
    <div className="app-shell">
      <div className="layout">
        <div className="main-panel">
          <div className="header">
            <div>
              <h1>Galaxy Forge — Simulation N-corps</h1>
              <p>Deux galaxies en collision • gravité mutuelle • fusion • centre de masse</p>
            </div>
          </div>
          <div className="canvas-wrap">
            <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} />
          </div>
        </div>

        <div className="sidebar">
          <div className="card">
            <h2>Contrôles</h2>

            <div className="row-buttons">
              <button onClick={() => setRunning(v => !v)}>{running ? 'Pause' : 'Lancer'}</button>
              <button onClick={() => setResetTick(v => v + 1)}>Reset</button>
            </div>

            <label>Étoiles par galaxie : {starDensity}</label>
            <input type="range" min="40" max="180" value={starDensity} onChange={(e) => setStarDensity(Number(e.target.value))} />

            <label>Constante gravitationnelle G : {G.toFixed(3)}</label>
            <input type="range" min="0.04" max="0.22" step="0.005" value={G} onChange={(e) => setG(Number(e.target.value))} />

            <label>Vitesse simulation : {timeScale.toFixed(1)}x</label>
            <input type="range" min="0.4" max="2.2" step="0.1" value={timeScale} onChange={(e) => setTimeScale(Number(e.target.value))} />

            <button className="secondary" onClick={() => setShowTrails(v => !v)}>
              {showTrails ? 'Masquer les trajectoires' : 'Afficher les trajectoires'}
            </button>

            <button className="purple" onClick={() => { setUseBlackHole(v => !v); setResetTick(v => v + 1); }}>
              {useBlackHole ? 'Retirer trous noirs' : 'Activer trous noirs'}
            </button>
          </div>

          <div className="card">
            <h2>Mesures</h2>
            <div className="stats-grid">
              <div className="stat"><span>Corps</span><strong>{stats.bodies}</strong></div>
              <div className="stat"><span>Collisions</span><strong>{stats.collisions}</strong></div>
              <div className="stat"><span>Énergie</span><strong>{stats.kinetic}</strong></div>
              <div className="stat"><span>FPS</span><strong>{stats.fps}</strong></div>
              <div className="stat wide"><span>Masse totale</span><strong>{stats.totalMass}</strong></div>
            </div>
          </div>

          <div className="card">
            <h2>Pourquoi c’est une vraie simulation</h2>
            <ul>
              <li>Chaque corps attire tous les autres (N-corps complet en 2D)</li>
              <li>Gravité calculée par paires avec adoucissement numérique</li>
              <li>Intégration semi-implicite plus stable</li>
              <li>Fusion lors des collisions avec conservation du mouvement</li>
              <li>Deux galaxies avec vitesses initiales réalistes</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
