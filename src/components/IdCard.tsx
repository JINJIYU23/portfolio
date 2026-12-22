import { useEffect, useRef, useState } from "react";
import { motion, useAnimationFrame, useMotionValue, useSpring, useTransform } from "motion/react";
import useReducedMotion from "../hooks/useReducedMotion";
import { descent, useDescent } from "../lib/descentStore";
import "../styles/IdCard.css";

interface IdCardProps {
  imageSrc: string;
  altText: string;
  name: string;
  role: string;
  id: string;
  /** Lines shown on the back of the card. */
  checklist: string[];
}

const swing = { stiffness: 90, damping: 14, mass: 1.2 };
const clamp = (v: number, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

// The drop: the card falls on a rope that pays out behind it, the rope snaps taut and stretches like a bungee,
// throws the card back up (the rope goes slack and bows), and the bounces die down.
const WINDUP = 150; // ms between the trigger and the release
const GRAVITY = 5200; // px/s² while the rope is slack
const STIFFNESS = 430; // rope pull per px of stretch
const DAMPING = 9; // how much each catch absorbs (roughly halves the bounce)
const START = 0.9; // the card starts this fraction of the rope length above its resting place

/**
 * Employee badge on the end of the mascot's rope. When the climbing mascot reaches the end of its rope it lets the
 * card go: the card drops, the rope catches it and it bounces and swings to rest (see the constants above).
 * After that it swings toward the cursor, tilts with scroll velocity, and flips on hover (pointer devices)
 * or tap / Enter to reveal the checklist.
 * The rope is drawn as a curve so it can bow when slack and quiver when it snaps taut; the bar-shaped strap
 * element only reserves its space.
 */
export default function IdCard({ imageSrc, altText, name, role, id, checklist }: IdCardProps) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const strapRef = useRef<HTMLSpanElement>(null);
  const ropeRef = useRef<SVGSVGElement>(null);
  const [flipped, setFlipped] = useState(false);
  const [hovering, setHovering] = useState(false);

  // The mascot lets the card go. If no mascot is climbing (it failed to start), fall back to the card's own
  // trigger: drop once the top of the rope has scrolled up to the top third of the screen.
  const guided = useDescent((s) => s.active);
  const released = useDescent((s) => s.dropped);
  const [selfReleased, setSelfReleased] = useState(false);
  const dropped = reduce || (guided ? released : selfReleased);

  // Cursor offset from the card centre, -1..1
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  // Scroll velocity, -1..1
  const sv = useMotionValue(0);
  const sx = useSpring(mx, swing);
  const sy = useSpring(my, swing);
  const ss = useSpring(sv, { stiffness: 70, damping: 12, mass: 1 });
  const cursorSwing = useTransform(sx, [-1, 1], [-9, 9]); // pendulum swing around the rope top
  const leanX = useTransform(sy, [-1, 1], [6, -6]); // lean toward the cursor
  const scrollX = useTransform(ss, [-1, 1], [-14, 14]); // perspective tilt while scrolling
  const rotateX = useTransform(() => leanX.get() + scrollX.get());

  // Drop state. One simulation drives the card, the rope and the swing so they stay in sync.
  const dropY = useMotionValue(0);
  const dropOpacity = useMotionValue(reduce ? 1 : 0);
  const scaleX = useMotionValue(1);
  const scaleY = useMotionValue(1);
  const dropSwing = useMotionValue(0); // degrees
  const ropeD = useMotionValue("");
  const rotateZ = useTransform(() => cursorSwing.get() + dropSwing.get());
  const fx = useRef({ t0: 0, y: 0, v: 0, th: 0, vth: 0, started: false, caught: false, done: false, catchAt: -1e9, twang: 0 });

  /**
   * Rope from its top to the card's clip. Its top is where the mascot's own rope ends (at its feet), so it must
   * leave that point straight down, as one rope: spare length (`slack` px) gathers into a belly lower down, never
   * at the top. Just after a catch the taut rope quivers a little.
   */
  const drawRope = (len: number, slack: number, now: number) => {
    const f = fx.current;
    if (len <= 1) return ropeD.set("");
    const belly = slack > 0.5 ? 0.5 * Math.sqrt((3 * len * slack) / 8) : 0; // how far the slack rope hangs to the side
    let quiver = 0;
    if (!belly) {
      const tau = (now - f.catchAt) / 1000;
      if (tau >= 0 && tau < 0.7) quiver = f.twang * Math.exp(-tau / 0.16) * Math.sin(2 * Math.PI * 13 * tau);
    }
    // A cubic that starts vertical: the first handle sits straight below the top; only the second moves sideways.
    // (2.27 = 1 / the curve's weight on that handle at its widest point, so `belly` is the real sideways reach.)
    const side = belly * 2.27 + quiver * 2.27;
    ropeD.set(`M0 0C0 ${(len * 0.34).toFixed(1)} ${side.toFixed(1)} ${(len * 0.72).toFixed(1)} 0 ${len.toFixed(1)}`);
  };

  useAnimationFrame((_, delta) => {
    if (reduce) return;
    const f = fx.current;
    const H = strapRef.current?.offsetHeight || 192;
    const now = performance.now();
    if (!dropped) {
      if (f.t0) {
        Object.assign(f, { t0: 0, started: false, caught: false, done: false, th: 0, vth: 0 });
        dropOpacity.set(0);
        dropSwing.set(0);
        ropeD.set("");
      }
      return;
    }
    if (!f.t0) f.t0 = now;
    if (now - f.t0 < WINDUP) return;
    if (!f.started) Object.assign(f, { started: true, y: -H * START, v: 260 });

    const dt = Math.min(1 / 30, Math.max(0.001, delta / 1000));
    const h = dt / 4;
    for (let i = 0; i < 4; i++) {
      if (!f.done) {
        const taut = f.y > 0;
        f.v += (taut ? -STIFFNESS * f.y - DAMPING * f.v : GRAVITY) * h;
        const before = f.y;
        f.y += f.v * h;
        if (before <= 0 && f.y > 0) {
          // The rope snaps taut: it flashes and quivers (harder catches quiver more).
          f.catchAt = now;
          f.twang = 7 * clamp(f.v / 1300, 0, 1);
          if (!f.caught) {
            f.caught = true;
            f.vth += 0.7; // the first catch kicks the card sideways into a swing
            const rope = ropeRef.current;
            rope?.classList.add("is-taut");
            window.setTimeout(() => rope?.classList.remove("is-taut"), 60);
            descent.emitCatch(f.v); // and yanks the mascot holding the other end
          }
        }
        if (f.caught && Math.abs(f.y) < 0.4 && Math.abs(f.v) < 14) Object.assign(f, { y: 0, v: 0, done: true });
      }
      // The sideways swing keeps dying down after the bounces have stopped.
      f.vth += (-34 * f.th - 1.7 * f.vth) * h;
      f.th += f.vth * h;
    }

    // The card grows as it falls and is full size exactly when the rope catches it.
    const pop = f.caught ? 1 : 0.14 + 0.86 * smooth(clamp(1 - f.y / (-H * START), 0, 1));
    const stretch = f.done ? 0 : clamp(f.v / 14000, -0.07, 0.08); // long while falling, squashed on the catch
    dropY.set(f.y);
    scaleX.set(pop);
    scaleY.set(pop * (1 + stretch));
    dropOpacity.set(clamp((now - f.t0 - WINDUP) / 50, 0, 1));
    dropSwing.set((f.th * 180) / Math.PI);
    // First fall: the rope pays out behind the card. After the first catch its length is fixed, so when the card
    // is thrown back up the spare length bows.
    drawRope(H + f.y, f.caught ? Math.max(0, -f.y) : 0, now);
  });

  // Reduced motion: the card just hangs there. Keep the static rope as long as the strap's space.
  useEffect(() => {
    if (!reduce) return;
    const el = strapRef.current;
    if (!el) return;
    const draw = () => ropeD.set(`M0 0L0 ${el.offsetHeight}`);
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [reduce, ropeD]);

  // Scroll → tilt. Decays back to 0 when scrolling stops.
  useEffect(() => {
    if (reduce) return;
    let last = window.scrollY;
    let timer = 0;
    const onScroll = () => {
      const y = window.scrollY;
      sv.set(clamp((y - last) / 40));
      last = y;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => sv.set(0), 90);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
    };
  }, [reduce, sv]);

  // Fallback trigger, only while no mascot is driving the drop.
  useEffect(() => {
    if (reduce || guided || selfReleased) return;
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const check = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      if (r.top <= window.innerHeight * 0.3 && r.bottom > 0) setSelfReleased(true);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reduce, guided, selfReleased]);

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduce || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    mx.set(clamp((e.clientX - (r.left + r.width / 2)) / (r.width * 1.2)));
    my.set(clamp((e.clientY - (r.top + r.height / 2)) / (r.height * 1.2)));
  };
  const onLeave = () => {
    mx.set(0);
    my.set(0);
  };

  const showBack = flipped || hovering;

  return (
    <div className="idcard" ref={ref} onPointerMove={onMove} onPointerLeave={onLeave}>
      <motion.div className="idcard__hang" style={reduce ? undefined : { rotateZ }}>
        {/* Reserves the rope's length; the rope itself is the curve drawn over it. */}
        <span ref={strapRef} className="idcard__strap" aria-hidden="true" />
        <svg ref={ropeRef} className="idcard__rope" aria-hidden="true">
          {/* Narrow screens: the mascot's rope is on the left rail, so this rope hangs from its own peg. */}
          <motion.circle className="idcard__peg" r="4" style={{ opacity: dropOpacity }} />
          <motion.path className="rope__base" d={ropeD} />
          <motion.path className="rope__mid" d={ropeD} />
          <motion.path className="rope__hi" d={ropeD} />
        </svg>

        <motion.div
          className="idcard__drop"
          style={reduce ? undefined : { y: dropY, opacity: dropOpacity, scaleX, scaleY }}
        >
          <span className="idcard__clip" aria-hidden="true" />

          <motion.button
            type="button"
            className="idcard__card"
            style={reduce ? undefined : { rotateX }}
            onClick={() => setFlipped((f) => !f)}
            onMouseEnter={(e) => {
              // Hover-flip only for real pointers; touch goes through click.
              if (window.matchMedia("(hover: hover)").matches && e.buttons === 0) setHovering(true);
            }}
            onMouseLeave={() => setHovering(false)}
            aria-pressed={flipped}
            aria-label={showBack ? "사원증 앞면 보기" : "사원증 뒷면 보기"}
          >
            <motion.div
              className="idcard__faces"
              animate={{ rotateY: showBack ? 180 : 0 }}
              transition={reduce ? { duration: 0.15 } : { type: "spring", stiffness: 170, damping: 20 }}
            >
              <div className="idcard__face idcard__front" aria-hidden={showBack}>
                <span className="idcard__hole" aria-hidden="true" />
                <p className="idcard__label">DEVELOPER ID</p>
                <img className="idcard__photo" src={imageSrc} alt={altText} width={300} height={300} />
                <p className="idcard__name">{name}</p>
                <p className="idcard__role">{role}</p>
                <span className="idcard__barcode" aria-hidden="true" />
                <p className="idcard__id">{id}</p>
              </div>
              <div className="idcard__face idcard__back" aria-hidden={!showBack}>
                <span className="idcard__hole" aria-hidden="true" />
                <p className="idcard__label">WHAT I AM</p>
                <ul className="idcard__list">
                  {checklist.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <p className="idcard__sign" aria-hidden="true">
                  {name}
                </p>
              </div>
            </motion.div>
          </motion.button>
        </motion.div>
      </motion.div>
    </div>
  );
}
