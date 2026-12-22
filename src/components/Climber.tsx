import { useEffect, useRef } from "react";
import gsap from "gsap";
import { CLIMBER, CLIMBER_FRAMES, type ClimberFrame } from "../data/climber";
import { descent } from "../lib/descentStore";
import MascotFace, { type MascotFaceHandle } from "./MascotFace";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** 줄을 이루는 세 겹의 선: [클래스, 굵기 비율]. 어두운 바탕 · 본색 · 가운데 하이라이트. */
const STRANDS = [
  ["rope__base", 1],
  ["rope__mid", 0.62],
  ["rope__hi", 0.2],
] as const;

/** 히어로에서 스크롤을 화면 높이의 이만큼 내리는 동안 정주가 작아지며 제자리를 잡는다 */
const SETTLE = 0.55;
/** 그 뒤로 몸 가운데가 머무는 화면 높이 */
const PIN = 0.46;
/** 사원증이 떨어진 뒤 이만큼 지나면 손을 흔든다 (ms) */
const LANDED_AFTER = 950;

/**
 * 줄 타는 정주. 히어로에서 내비에 걸린 줄에 매달려 있다가, 스크롤하면 손을 바꿔 잡으며 Experience를 따라 내려오고,
 * 줄 끝에서 사원증을 떨어뜨린다. 줄은 늘 정주 위쪽에만 있고, 사원증이 떨어진 뒤에만 그 아래로 이어진다.
 * 정주는 화면에 고정된 요소 하나이고, 위치·컷·표정은 스크롤에서 매 프레임 계산한다.
 * 동작 줄이기 설정에서는 렌더하지 않는다 (히어로에 ClimberStill이 대신 들어간다).
 */
export default function Climber() {
  const rootRef = useRef<HTMLDivElement>(null);
  const swingRef = useRef<HTMLDivElement>(null);
  const ropeRef = useRef<SVGSVGElement>(null);
  const faceRef = useRef<MascotFaceHandle>(null);
  const frameRefs = useRef<Partial<Record<ClimberFrame, HTMLImageElement | null>>>({});
  /** 눌렀을 때의 반응은 렌더 바깥(프레임 루프)의 상태를 건드린다 */
  const pokeRef = useRef<() => void>(() => {});

  useEffect(() => {
    const root = rootRef.current;
    const swing = swingRef.current;
    const rope = ropeRef.current;
    const hero = document.querySelector<HTMLElement>(".hero");
    const slot = document.querySelector<HTMLElement>(".hero__slot");
    const nav = document.querySelector<HTMLElement>(".nav-pill");
    const xp = document.getElementById("experience");
    const card = document.querySelector<HTMLElement>(".idcard");
    if (!root || !swing || !rope || !hero || !slot || !nav || !xp || !card) return;
    const itemEls = Array.from(xp.querySelectorAll<HTMLElement>(".tl__item"));
    const live = Array.from(rope.querySelectorAll<SVGPathElement>(".rope__live"));
    const trail = Array.from(rope.querySelectorAll<SVGPathElement>(".rope__trail"));
    const strands = Array.from(rope.querySelectorAll<SVGPathElement>("path"));

    // ---------- 측정 (문서 좌표) ----------
    const M = {
      vh: 0,
      rem: 16,
      wide: true,
      baseW: 1,
      slot: { top: 0, cx: 0, h: 0 },
      heroH: 0,
      spineX: 0,
      cardTop: 0,
      cardCx: 0,
      nav: { l: 0, r: 0, b: 0 },
      items: [] as { cy: number; h: number; side: -1 | 1 }[],
    };
    const measure = () => {
      const S = window.scrollY;
      M.vh = window.innerHeight;
      M.rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      M.wide = window.innerWidth >= 56 * M.rem;
      M.baseW = root.offsetWidth;
      const sr = slot.getBoundingClientRect();
      M.slot = { top: sr.top + S, cx: sr.left + sr.width / 2, h: sr.height };
      M.heroH = hero.offsetHeight;
      const cr = card.getBoundingClientRect();
      M.cardTop = cr.top + S;
      M.cardCx = cr.left + cr.width / 2;
      const nr = nav.getBoundingClientRect();
      M.nav = { l: nr.left, r: nr.right, b: nr.bottom };
      M.items = itemEls.map((el) => {
        const r = el.getBoundingClientRect();
        // 좁은 화면에선 카드가 모두 줄 오른쪽에 있다
        return { cy: r.top + S + r.height / 2, h: r.height, side: M.wide && el.classList.contains("tl__item--left") ? -1 : 1 };
      });
      // 줄은 경험마다 찍히는 구슬을 지난다 (넓은 화면: 가운데, 좁은 화면: 왼쪽)
      const dot = itemEls[0]?.querySelector<HTMLElement>(".tl__dot");
      const dr = dot?.getBoundingClientRect();
      M.spineX = dr ? dr.left + dr.width / 2 : M.cardCx;
    };

    // ---------- 프레임 사이에 이어지는 상태 ----------
    const st = {
      e: 0, // 잡았다 미끄러지는 위아래 출렁임 (px)
      ve: 0,
      idle: 0,
      frame: "" as ClimberFrame | "",
      movedAt: -1e9,
      revealed: 0,
      dropped: false,
      droppedAt: 0,
      wasArrived: false,
      vel: 0,
      lastS: window.scrollY,
      lastT: performance.now(),
      shown: false,
    };
    const pointer = { x: 0, y: 0, at: -1e9 };
    const onPointer = (ev: PointerEvent) => {
      pointer.x = ev.clientX;
      pointer.y = ev.clientY;
      pointer.at = performance.now();
    };
    pokeRef.current = () => {
      const now = performance.now();
      st.ve -= 260; // 누르면 움찔 튀어 오른다
      faceRef.current?.blink(now);
      faceRef.current?.surprise(now, 450);
    };
    // 사원증 줄이 팽팽해지는 순간, 정주도 아래로 확 당겨진다
    const offCatch = descent.onCatch((speed) => {
      st.ve += clamp(speed * 0.24, 120, 360);
      faceRef.current?.surprise(performance.now(), 380);
    });

    const ropeTop = (x: number) => (x > M.nav.l && x < M.nav.r ? M.nav.b - 2 : -8); // 줄은 내비 알약 아래에서 나온다

    const tick = () => {
      const now = performance.now();
      const dt = clamp((now - st.lastT) / 1000, 0.001, 1 / 30);
      st.lastT = now;
      const S = window.scrollY;
      st.vel = lerp(st.vel, (S - st.lastS) / dt, 0.25);
      st.lastS = S;
      const vel = st.vel;

      // 크기와 자리: 히어로의 제자리 → 화면 중간에 고정 → 줄 끝(사원증 줄 머리)에서 멈춤
      const P = clamp(S / (M.vh * SETTLE));
      const w = lerp(M.baseW, (M.wide ? 7.2 : 4.6) * M.rem, easeOut(P));
      const hImg = w / CLIMBER.aspect;
      const figTop = CLIMBER.top * hImg;
      const figBot = CLIMBER.feet * hImg;
      const pinC = lerp(M.slot.top + M.slot.h / 2, M.vh * PIN, easeInOut(P));
      let top = pinC - (figTop + figBot) / 2;
      // 줄 끝: 정주가 잡은 줄의 끝(발끝)이 사원증 줄이 시작하는 자리에 딱 닿는 곳에서 멈춘다.
      // 그래야 사원증 줄이 몸 뒤 어딘가가 아니라 정주가 잡은 바로 그 줄에서 이어져 나온다. (2px는 이음매를 덮는 겹침)
      const endTop = M.cardTop + 2 - CLIMBER.ropeEnd * hImg;
      // 넓은 화면에선 줄이 가운데라 사원증까지 한 줄로 이어진다. 좁은 화면에선 줄이 왼쪽 레일이라
      // 정주는 레일 끝에서 멈추고, 사원증은 가운데에서 따로 떨어진다 (카드 위를 가로질러 가지 않도록).
      const ropeX = lerp(M.slot.cx, M.spineX, easeInOut(P));
      const arrived = S + top >= endTop;
      if (arrived) top = endTop - S;
      const cy = top + (figTop + figBot) / 2;

      // 경험: 정주가 점에 닿으면 카드와 연도가 나온다. 구슬은 정주보다 위에 있는 것만 보인다.
      let passed = 0;
      let side: -1 | 0 | 1 = 0;
      for (const it of M.items) {
        if (S + cy >= it.cy - 8) passed += 1;
        if (!arrived && Math.abs(S + cy - it.cy) < it.h / 2 + 24 && S + cy >= it.cy - 8) side = it.side;
      }
      if (passed > st.revealed) {
        st.revealed = passed;
        st.ve += 70; // 닿는 순간 움찔
        faceRef.current?.cheer(now, 950); // 그리고 잠깐 눈웃음
      }
      if (arrived && !st.dropped) {
        st.dropped = true;
        st.droppedAt = now;
      }
      if (arrived && !st.wasArrived) st.ve -= 150; // 놓기 직전, 살짝 움츠린다
      st.wasArrived = arrived;
      descent.set({ revealed: st.revealed, passed, dropped: st.dropped });

      // 손 바꿔 잡기: 스크롤 거리에 맞춰 두 컷을 번갈아 쓴다. 잡은 동안 살짝 딸려 올라갔다가 미끄러져 내려와 다시 잡는다.
      const step = M.wide ? 72 : 56;
      if (Math.abs(vel) > 50) st.movedAt = now;
      const moving = now - st.movedAt < 200;
      const idx = Math.floor(S / step);
      const u = S / step - idx;
      const landed = st.dropped && now - st.droppedAt > LANDED_AFTER;
      // 좁은 화면의 줄 끝에서는 손을 흔들지 않는다 (왼쪽 레일이라 뻗은 손이 화면 밖으로 나간다)
      const frame: ClimberFrame = moving ? (((idx % 2) + 2) % 2 ? "two" : "one") : S < 8 || (arrived && landed && M.wide) ? "wave" : "one";
      const amp = clamp(w * 0.08, 6, 18);
      const eT = moving ? -amp * (u < 0.7 ? u / 0.7 : (1 - u) / 0.3) : 0;
      const h = dt / 3;
      for (let i = 0; i < 3; i++) {
        st.ve += (-260 * (st.e - eT) - 22 * st.ve) * h;
        st.e += st.ve * h;
      }
      st.e = clamp(st.e, -40, 40);
      const wantIdle = Math.abs(vel) < 40 ? 1 : 0;
      st.idle += (wantIdle - st.idle) * (1 - Math.exp(-dt * (wantIdle ? 1.6 : 9)));
      const breath = 1 + Math.sin((now / 1000) * 2.1) * 0.006 * st.idle; // 가만히 있을 땐 숨만 쉰다

      if (frame !== st.frame) {
        if (st.frame) frameRefs.current[st.frame]?.classList.remove("is-on");
        frameRefs.current[frame]?.classList.add("is-on");
        st.frame = frame;
        // 줄을 잡은 윗손을 축으로 삼는다. 그림 속 줄이 살짝 기울어 있어 그만큼 돌려 수직으로 세운다.
        swing.style.transformOrigin = `${CLIMBER.ropeX * 100}% ${CLIMBER.frames[frame].hand * 100}%`;
        swing.style.rotate = `${CLIMBER.lean}deg`;
      }
      const hand = CLIMBER.frames[frame].hand;
      const x = ropeX - CLIMBER.ropeX * w;
      const y = top + st.e;
      root.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${(w / M.baseW).toFixed(4)})`;
      swing.style.scale = `1 ${breath.toFixed(4)}`;
      if (!st.shown) {
        root.style.visibility = "visible";
        st.shown = true;
      }

      faceRef.current?.update(
        {
          eyeX: x + CLIMBER.face.x * w,
          eyeY: y + CLIMBER.face.y * hImg,
          velocity: vel,
          side,
          down: arrived ? 1 : 0,
          happy: arrived && st.dropped && now - st.droppedAt > 900 && now - st.droppedAt < 3800,
          pointer,
        },
        now,
        dt,
      );

      // 줄: 내비에서 윗손까지. 사원증이 떨어진 뒤에는 정주에서 사원증 줄 머리까지도 이어진다.
      const y0 = ropeTop(ropeX);
      const handY = y + hand * hImg;
      const ropeW = Math.max(3, CLIMBER.ropeW * w);
      const liveD = handY > y0 + 2 ? `M${ropeX.toFixed(1)} ${y0.toFixed(1)}L${ropeX.toFixed(1)} ${handY.toFixed(1)}` : "";
      const t1 = M.cardTop - S + 1;
      const sameLine = Math.abs(ropeX - M.cardCx) < 1;
      const trailD = st.dropped && sameLine && t1 > y + figBot - 2 ? `M${ropeX.toFixed(1)} ${handY.toFixed(1)}L${ropeX.toFixed(1)} ${t1.toFixed(1)}` : "";
      live.forEach((p) => p.setAttribute("d", liveD));
      trail.forEach((p) => p.setAttribute("d", trailD));
      strands.forEach((p) => (p.style.strokeWidth = `${(ropeW * Number(p.dataset.k)).toFixed(2)}px`));
    };

    measure();
    descent.set({ active: true, revealed: 0, passed: 0, dropped: false });

    // 처음 들어왔을 때: 줄이 먼저 떨어지고 정주가 그 줄을 타고 내려온다
    let introTimer = 0;
    if (window.scrollY < 10) {
      root.classList.add("climber--intro");
      rope.classList.add("rope--intro");
      introTimer = window.setTimeout(() => {
        root.classList.remove("climber--intro");
        rope.classList.remove("rope--intro");
      }, 1500);
    }

    // 부드러운 스크롤(Lenis)이 같은 틱에서 먼저 스크롤 위치를 옮기도록, 한 프레임 늦게 등록한다
    let raf = requestAnimationFrame(() => {
      raf = 0;
      gsap.ticker.add(tick);
    });
    let rz = 0;
    const remeasure = () => {
      cancelAnimationFrame(rz);
      rz = requestAnimationFrame(measure);
    };
    const ro = new ResizeObserver(remeasure);
    ro.observe(document.body);
    window.addEventListener("resize", remeasure);
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.fonts?.ready.then(remeasure);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      cancelAnimationFrame(rz);
      window.clearTimeout(introTimer);
      gsap.ticker.remove(tick);
      ro.disconnect();
      window.removeEventListener("resize", remeasure);
      window.removeEventListener("pointermove", onPointer);
      offCatch();
      pokeRef.current = () => {};
      root.style.visibility = "";
      descent.set({ active: false, revealed: 0, passed: 0, dropped: false });
    };
  }, []);

  return (
    <>
      <svg className="rope" ref={ropeRef} aria-hidden="true">
        <g className="rope__g">
          {(["rope__trail", "rope__live"] as const).map((part) =>
            STRANDS.map(([strand, k]) => <path key={part + strand} className={`${part} ${strand}`} data-k={k} />),
          )}
        </g>
      </svg>
      <div className="climber" ref={rootRef} aria-hidden="true">
        <div className="climber__drop">
          <div className="climber__swing" ref={swingRef}>
            <div className="climber__box" onPointerDown={() => pokeRef.current()}>
              {CLIMBER_FRAMES.map((name) => (
                <img
                  key={name}
                  className="climber__frame"
                  ref={(el) => {
                    frameRefs.current[name] = el;
                  }}
                  src={CLIMBER.frames[name].src}
                  alt=""
                  draggable={false}
                />
              ))}
              <MascotFace ref={faceRef} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/** 움직이지 않는 정주. 동작 줄이기 설정에서 히어로 자리에 그대로 놓인다 (손 흔드는 컷 + 웃는 얼굴). */
export function ClimberStill() {
  return (
    <div className="climber-still" aria-hidden="true">
      <div className="climber__box">
        <img className="climber__frame is-on" src={CLIMBER.frames.wave.src} alt="" />
        <MascotFace />
      </div>
    </div>
  );
}
