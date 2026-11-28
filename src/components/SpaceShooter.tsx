"use client";

import { useEffect, useRef, useState } from "react";

// A small black-and-white pixel space shooter: shoot the falling bugs before they reach you.
// The game is drawn at a tiny resolution (W×H) and scaled up with smoothing off, so every pixel is a chunky block.

// Higher resolution = smaller pixels, so the sprites and stars look smaller on the same-size window.
// Bug speeds are in game pixels, so going from 160 to 224 wide also makes them ~30% slower on screen.
const W = 224;
const H = 182;
const HI_KEY = "shooter-hi";

// 1 = white pixel. Sprites are original: a small arrow ship and two kinds of "bug".
const SHIP = ["....1....", "...111...", "...111...", "..11111..", ".1111111.", "11.111.11", "1...1...1"];
const BUGS = [
  ["1.....1", ".1...1.", "..111..", "1.111.1", ".11111.", "1.111.1", "..1.1.."], // small bug: antennae and legs
  [".1...1.", "..111..", "1111111", ".11.11.", "1111111", ".11111.", "1.1.1.1"], // beetle: takes two hits
];

type Bug = { x: number; y: number; vy: number; drift: number; sprite: string[]; hp: number };
type Shot = { x: number; y: number };
type Spark = { x: number; y: number; vx: number; vy: number; life: number };
type Phase = "idle" | "playing" | "paused" | "over";

const sprite = (g: CanvasRenderingContext2D, rows: string[], x: number, y: number) => {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] === "1") g.fillRect(Math.round(x) + i, Math.round(y) + j, 1, 1);
  });
};

export function SpaceShooter() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [score, setScore] = useState(0);
  const [hi, setHi] = useState(0);
  const [lives, setLives] = useState(3);
  const phaseRef = useRef<Phase>("idle");
  const startRef = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;

    // Background stars: fixed positions, scrolling down for a sense of speed.
    const stars = Array.from({ length: 60 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: 10 + Math.random() * 30 }));
    let shipX = W / 2;
    let shipY = H - 6; // ship's bottom edge
    let bugs: Bug[] = [];
    let shots: Shot[] = [];
    let sparks: Spark[] = [];
    let keys = new Set<string>();
    let pointer: { x: number; y: number } | null = null;
    let firing = false;
    let cooldown = 0;
    let spawn = 0;
    let elapsed = 0;
    let hurt = 0; // seconds of blink after being hit
    let pts = 0;
    let hp = 3;

    const setP = (p: Phase) => {
      phaseRef.current = p;
      setPhase(p);
    };
    const start = () => {
      bugs = [];
      shots = [];
      sparks = [];
      shipX = W / 2;
      shipY = H - 6;
      elapsed = 0;
      spawn = 0.5;
      hurt = 0;
      pts = 0;
      hp = 3;
      setScore(0);
      setLives(3);
      try {
        setHi(Number(localStorage.getItem(HI_KEY)) || 0); // read here, not on mount, to avoid an extra render
      } catch {}
      setP("playing");
      canvas.focus();
    };
    startRef.current = start;

    const burst = (x: number, y: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 15 + Math.random() * 35;
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.3 + Math.random() * 0.3 });
      }
    };

    const update = (dt: number) => {
      elapsed += dt;
      // Move: keyboard, or follow the pointer/finger.
      const dx = (keys.has("ArrowRight") || keys.has("d") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("a") ? 1 : 0);
      const dy = (keys.has("ArrowDown") || keys.has("s") ? 1 : 0) - (keys.has("ArrowUp") || keys.has("w") ? 1 : 0);
      if (dx || dy) {
        shipX += dx * 126 * dt;
        shipY += dy * 112 * dt;
      } else if (pointer) {
        shipX += (pointer.x - shipX) * Math.min(1, dt * 12);
        shipY += (pointer.y + 3 - shipY) * Math.min(1, dt * 12); // ship centred on the cursor
      }
      shipX = Math.max(5, Math.min(W - 5, shipX));
      shipY = Math.max(12, Math.min(H - 1, shipY));

      cooldown -= dt;
      if ((firing || keys.has(" ")) && cooldown <= 0) {
        shots.push({ x: shipX, y: shipY - 10 });
        cooldown = 0.22;
      }
      for (const s of shots) s.y -= 182 * dt;
      shots = shots.filter((s) => s.y > -4);

      // Bugs come faster and more often as time goes on.
      spawn -= dt;
      if (spawn <= 0) {
        const tough = elapsed > 20 && Math.random() < 0.3;
        bugs.push({
          x: 4 + Math.random() * (W - 12),
          y: -8,
          vy: 12 + Math.random() * 10 + elapsed * 0.4,
          drift: (Math.random() - 0.5) * 2,
          sprite: tough ? BUGS[1] : BUGS[0],
          hp: tough ? 2 : 1,
        });
        spawn = Math.max(0.35, 1.3 - elapsed * 0.015) * (0.6 + Math.random() * 0.8);
      }
      for (const b of bugs) {
        b.y += b.vy * dt;
        b.x += Math.sin(elapsed * 2 + b.drift * 5) * b.drift * 12 * dt;
      }

      // Hits: shot vs bug (bug box 7×7).
      for (const s of shots) {
        for (const b of bugs) {
          if (b.hp > 0 && s.x >= b.x - 1 && s.x <= b.x + 8 && s.y >= b.y && s.y <= b.y + 7) {
            b.hp -= 1;
            s.y = -99;
            if (b.hp === 0) {
              pts += b.sprite === BUGS[1] ? 25 : 10;
              setScore(pts);
              burst(b.x + 3, b.y + 3, 10);
            } else burst(b.x + 3, b.y + 3, 3);
            break;
          }
        }
      }
      // Bug reaches the ship or the bottom: lose a life.
      hurt -= dt;
      for (const b of bugs) {
        if (b.hp <= 0) continue;
        const touches = b.y + 7 >= shipY - 7 && b.y <= shipY && Math.abs(b.x + 3 - shipX) < 7;
        if (touches || b.y > H) {
          b.hp = 0;
          burst(b.x + 3, Math.min(b.y, H - 4), 8);
          if (hurt <= 0) {
            hp -= 1;
            hurt = 1;
            setLives(hp);
            if (hp <= 0) {
              burst(shipX, shipY - 4, 30);
              setP("over");
              try {
                const best = Math.max(pts, Number(localStorage.getItem(HI_KEY)) || 0);
                localStorage.setItem(HI_KEY, String(best));
                setHi(best);
              } catch {
                setHi((h) => Math.max(h, pts));
              }
            }
          }
        }
      }
      bugs = bugs.filter((b) => b.hp > 0);
    };

    const draw = (dt: number) => {
      g.fillStyle = "#000";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      for (const s of stars) {
        s.y += s.s * dt;
        if (s.y > H) s.y -= H;
        g.globalAlpha = s.s > 25 ? 1 : 0.5;
        g.fillRect(Math.round(s.x), Math.round(s.y), 1, 1);
      }
      g.globalAlpha = 1;
      for (const b of bugs) sprite(g, b.sprite, b.x, b.y);
      for (const s of shots) g.fillRect(Math.round(s.x), Math.round(s.y), 1, 3);
      for (const p of sparks) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        g.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
      }
      sparks = sparks.filter((p) => p.life > 0);
      const blink = hurt > 0 && Math.floor(hurt * 10) % 2 === 0;
      if (phaseRef.current !== "over" && !blink) sprite(g, SHIP, shipX - 4, shipY - 7);
    };

    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const p = phaseRef.current;
      if (p === "playing") update(dt);
      if (p !== "paused") draw(p === "idle" ? dt * 0.5 : dt);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    // Keys only count while the game has focus, so the page still scrolls normally otherwise.
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const p = phaseRef.current;
      if (k === "Enter" || (k === " " && p !== "playing")) {
        e.preventDefault();
        if (p === "paused") setP("playing");
        else if (p !== "playing") start();
        return;
      }
      if ((k === "p" || k === "Escape") && (p === "playing" || p === "paused")) {
        setP(p === "playing" ? "paused" : "playing");
        return;
      }
      if ([" ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(k)) e.preventDefault();
      keys.add(k);
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    const toGame = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
    };
    const onPointerDown = (e: PointerEvent) => {
      if (phaseRef.current !== "playing") return;
      pointer = toGame(e);
      firing = true;
      canvas.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (phaseRef.current === "playing" && (firing || e.pointerType === "mouse")) pointer = toGame(e);
    };
    const onPointerUp = () => {
      firing = false;
    };
    const onBlur = () => {
      keys = new Set();
      firing = false;
      if (phaseRef.current === "playing") setP("paused");
    };
    // Pause when scrolled out of view.
    const io = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting && phaseRef.current === "playing") setP("paused");
    });
    io.observe(canvas);

    canvas.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("keyup", onKeyUp);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("blur", onBlur);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      canvas.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("blur", onBlur);
    };
  }, []);

  const pad = (n: number) => String(n).padStart(5, "0");
  const overlay =
    phase === "idle" ? ["SPACE SHOOTER", "Shoot the bugs before they reach you"] :
    phase === "paused" ? ["PAUSED", ""] :
    phase === "over" ? ["GAME OVER", `Score ${pad(score)}`] : null;

  return (
    <section id="game" className="hidden py-16 space-y-6 dark:block">{/* dark mode only */}
      <h2 className="font-grotesk text-5xl font-bold">Take a break</h2>
      {/* A retro program window: title bar, then the black-and-white game screen. */}
      <div className="mx-auto max-w-3xl rounded-xs border-2 border-border bg-black font-mono text-white shadow-[4px_4px_0_0_var(--shadow-color)]">
        <div className="flex items-center justify-between gap-2 border-b-2 border-white px-3 py-1.5 text-xs sm:text-sm">
          <span className="hidden sm:inline">space_shooter.exe</span>
          <span className="ml-auto whitespace-nowrap tabular-nums">
            SCORE {pad(score)} · HI {pad(Math.max(hi, score))} · {"♥".repeat(Math.max(0, lives))}{"♡".repeat(3 - Math.max(0, lives))}
          </span>
        </div>
        <div className="relative">
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            tabIndex={0}
            aria-label="Space shooter game. Press Enter to start, arrow keys or the mouse to move, Space to shoot, P to pause."
            className="block aspect-[16/13] w-full touch-none outline-none [image-rendering:pixelated] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
          />
          {overlay && (
            <button
              type="button"
              onClick={() => (phase === "paused" ? ((phaseRef.current = "playing"), setPhase("playing"), canvasRef.current?.focus()) : startRef.current())}
              className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 text-center uppercase"
            >
              <span className="text-2xl font-bold tracking-widest sm:text-4xl">{overlay[0]}</span>
              {overlay[1] && <span className="text-xs normal-case sm:text-sm">{overlay[1]}</span>}
              <span className="mt-2 animate-pulse border-2 border-white px-3 py-1 text-xs sm:text-sm">
                {phase === "paused" ? "▶ resume" : phase === "over" ? "▶ play again" : "▶ press start"}
              </span>
            </button>
          )}
        </div>
        <p className="border-t-2 border-white px-3 py-1.5 text-[11px] sm:text-xs">
          <span className="hidden sm:inline">arrows / mouse move · space shoot · P pause</span>
          <span className="sm:hidden">drag to move · hold to shoot</span>
        </p>
      </div>
    </section>
  );
}
