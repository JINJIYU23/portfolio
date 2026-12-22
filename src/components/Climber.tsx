import { useEffect, useRef, type CSSProperties } from "react";
import gsap from "gsap";
import { CLIMBER, CLIMBER_FRAMES, type ClimberFrame } from "../data/climber";
import { descent } from "../lib/descentStore";
import MascotFace, { type MascotFaceHandle } from "./MascotFace";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** 줄을 이루는 세 겹의 선: [클래스, 굵기 비율]. 어두운 바탕 · 본색 · 가운데 하이라이트. */
const STRANDS = [
  ["rope__base", 1],
  ["rope__mid", 0.62],
  ["rope__hi", 0.2],
] as const;

/** 서 있는 정주 그림이 상자 안에서 놓이는 자리, 그리고 서 있는 정주의 한가운데(크기·위치를 바꿀 때의 축) */
const STAND_STYLE: CSSProperties = {
  left: `${CLIMBER.stand.left * 100}%`,
  top: `${CLIMBER.stand.top * 100}%`,
  width: `${CLIMBER.stand.w * 100}%`,
};
const POSE_ORIGIN: CSSProperties = { transformOrigin: `${CLIMBER.stand.cx * 100}% ${CLIMBER.stand.cy * 100}%` };

/** 히어로에서 스크롤을 화면 높이의 이만큼 내리는 동안 정주가 작아지며 제자리를 잡는다 */
const SETTLE = 0.55;
/** 그 뒤로 몸 가운데가 머무는 화면 높이 */
const PIN = 0.46;
/** 사원증이 떨어진 뒤 이만큼 지나면 손을 흔든다 (ms) */
const LANDED_AFTER = 950;

/** 줄을 잡는 데 걸리는 시간, 놓는 데 걸리는 시간 (초) */
const GRAB = 0.8;
const RELEASE = 0.6;

/**
 * 줄 타는 정주. 첫 화면에서는 줄 없이 히어로에 서 있다. 줄은 히어로의 글자(제목·버튼)보다 아래에서 시작하는데,
 * 스크롤을 시작하면 정주가 글자 아래로 뛰어내려 그 줄의 맨 위를 잡고, 거기서부터 손을 바꿔 잡으며 Experience를 따라 내려온다.
 * 줄 끝에서는 사원증을 떨어뜨린다. 줄은 늘 정주 위쪽에만 있고(시작점에서 정주까지), 사원증이 떨어진 뒤에만 그 아래로 이어진다.
 * 맨 위로 돌아오면 줄을 놓고 제자리로 뛰어올라 다시 선다.
 * 정주는 화면에 고정된 요소 하나이고, 위치·컷·표정은 스크롤에서 매 프레임 계산한다.
 * 동작 줄이기 설정에서는 렌더하지 않는다 (히어로에 ClimberStill이 대신 들어간다).
 */
export default function Climber() {
  const rootRef = useRef<HTMLDivElement>(null);
  const poseRef = useRef<HTMLDivElement>(null);
  const swingRef = useRef<HTMLDivElement>(null);
  const ropeRef = useRef<SVGSVGElement>(null);
  const faceRef = useRef<MascotFaceHandle>(null);
  const frameRefs = useRef<Partial<Record<ClimberFrame | "stand", HTMLImageElement | null>>>({});
  /** 눌렀을 때의 반응은 렌더 바깥(프레임 루프)의 상태를 건드린다 */
  const pokeRef = useRef<() => void>(() => {});

  useEffect(() => {
    const root = rootRef.current;
    const pose = poseRef.current;
    const swing = swingRef.current;
    const rope = ropeRef.current;
    const hero = document.querySelector<HTMLElement>(".hero");
    const slot = document.querySelector<HTMLElement>(".hero__slot");
    const actions = document.querySelector<HTMLElement>(".hero__actions");
    const xp = document.getElementById("experience");
    const card = document.querySelector<HTMLElement>(".idcard");
    if (!root || !pose || !swing || !rope || !hero || !slot || !actions || !xp || !card) return;
    const itemEls = Array.from(xp.querySelectorAll<HTMLElement>(".tl__item"));
    const live = Array.from(rope.querySelectorAll<SVGPathElement>(".rope__live"));
    const trail = Array.from(rope.querySelectorAll<SVGPathElement>(".rope__trail"));
    const strands = Array.from(rope.querySelectorAll<SVGPathElement>("path"));
    const knot = rope.querySelector<SVGCircleElement>(".rope__knot");

    // ---------- 측정 (문서 좌표) ----------
    const M = {
      vh: 0,
      rem: 16,
      wide: true,
      baseW: 1,
      slot: { top: 0, cx: 0, h: 0 },
      ropeStart: 0,
      spineX: 0,
      cardTop: 0,
      cardCx: 0,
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
      // 줄이 시작하는 곳: 히어로의 버튼 바로 아래. 히어로 안쪽(아래 여백)이라 다음 섹션과 겹치지 않는다.
      M.ropeStart = Math.min(actions.getBoundingClientRect().bottom + S + 2.25 * M.rem, hero.offsetHeight - 2 * M.rem);
      const cr = card.getBoundingClientRect();
      M.cardTop = cr.top + S;
      M.cardCx = cr.left + cr.width / 2;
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
      frame: "" as ClimberFrame | "stand" | "",
      grab: false, // 줄을 잡으려는 중인지
      g: 0, // 줄 잡기 진행: 0 서 있음 → 1 잡고 매달림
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

    const tick = () => {
      const now = performance.now();
      const dt = clamp((now - st.lastT) / 1000, 0.001, 1 / 30);
      st.lastT = now;
      const S = window.scrollY;
      st.vel = lerp(st.vel, (S - st.lastS) / dt, 0.25);
      st.lastS = S;
      const vel = st.vel;

      // 줄 잡기 (g: 0 히어로에 서 있음 → 1 줄을 잡고 매달림). 스크롤을 시작하면 움츠렸다가 폴짝 뛰어,
      // 글자 아래에 있는 줄의 맨 위로 내려앉는다. 맨 위로 돌아오면 반대로 제자리로 뛰어오른다.
      if (S > 16) st.grab = true;
      else if (S < 6) st.grab = false;
      st.g = clamp(st.g + (st.grab ? dt / GRAB : -dt / RELEASE));
      const g = st.g;
      // 맨 위로 돌아와 다시 제자리에 서면 모든 것을 처음으로 되돌린다: 줄도, 떨어진 사원증도, 드러난 경험도.
      // (그때는 전부 화면 밖이라 사라지는 게 보이지 않고, 다시 내려가면 처음처럼 하나씩 펼쳐진다.)
      if (g === 0 && (st.dropped || st.revealed)) {
        st.dropped = false;
        st.revealed = 0;
        st.wasArrived = false;
      }
      const windup = Math.sin(Math.PI * clamp(g / 0.3)); // 뛰기 전 움츠림
      const hop = Math.sin(Math.PI * clamp((g - 0.25) / 0.6)); // 폴짝 (살짝 떠올랐다가)
      const moveP = easeInOut(clamp((g - 0.28) / 0.6)); // 줄 쪽으로 내려가며 작아진다
      const holding = g >= 0.8; // 줄에 거의 닿았을 때 잡는 자세로 바뀐다

      // 크기와 자리: 줄 맨 위에 매달려 있다가(페이지와 함께 올라옴) → 화면 중간에 고정되어 줄을 타고 내려감 → 줄 끝에서 멈춤
      const P = clamp(S / (M.vh * SETTLE));
      const w = lerp(M.baseW, (M.wide ? 7.2 : 4.6) * M.rem, moveP);
      const hImg = w / CLIMBER.aspect;
      const figTop = CLIMBER.top * hImg;
      const figBot = CLIMBER.feet * hImg;
      const pinC = lerp(M.slot.top + M.slot.h / 2, M.vh * PIN, easeInOut(P));
      const hangTop = M.ropeStart - S - CLIMBER.frames.one.hand * hImg; // 윗손이 줄의 시작점에 있을 때
      let top = Math.max(pinC - (figTop + figBot) / 2, hangTop); // 줄은 시작점보다 위로는 없으니, 그보다 위로는 못 올라간다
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
      const climbFrame: ClimberFrame = moving ? (((idx % 2) + 2) % 2 ? "two" : "one") : arrived && landed && M.wide ? "wave" : "one";
      const frame: ClimberFrame | "stand" = holding ? climbFrame : "stand";
      const amp = clamp(w * 0.08, 6, 18);
      const eT = moving && holding ? -amp * (u < 0.7 ? u / 0.7 : (1 - u) / 0.3) : 0;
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
        // 줄을 잡은 윗손을 축으로 삼는다. 그림 속 줄이 살짝 기울어 있어 그만큼 돌려 수직으로 세운다. (서 있을 땐 돌리지 않는다)
        swing.style.transformOrigin = `${CLIMBER.ropeX * 100}% ${CLIMBER.frames[climbFrame].hand * 100}%`;
        swing.style.rotate = frame === "stand" ? "0deg" : `${CLIMBER.lean}deg`;
      }
      const hand = CLIMBER.frames[climbFrame].hand;
      const x = ropeX - CLIMBER.ropeX * w;
      const y = top + st.e;
      root.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${(w / M.baseW).toFixed(4)})`;
      swing.style.scale = `1 ${breath.toFixed(4)}`;
      // 서 있을 땐 히어로의 제자리 한가운데에 조금 크게 (페이지와 함께 움직인다). 뛰어내리면서 줄 위 자리·제 크기로 옮겨 간다.
      // 지금 그려진 자리에서 서 있을 자리까지의 차이를, 뛰는 진행도만큼만 남겨서 더해 준다.
      const rest = 1 - moveP;
      const toLocal = M.baseW / w; // 화면 px → 상자 안쪽 px
      const dx = (M.slot.cx - (x + CLIMBER.stand.cx * w)) * toLocal * rest;
      const dy = (M.slot.top + M.slot.h / 2 - S - (y + CLIMBER.stand.cy * hImg)) * toLocal * rest - 0.12 * M.baseW * hop;
      const sc = lerp(CLIMBER.stand.scale, 1, moveP);
      pose.style.translate = `${dx.toFixed(2)}px ${dy.toFixed(2)}px`;
      pose.style.scale = `${sc.toFixed(4)} ${(sc * (1 - 0.06 * windup + 0.05 * hop)).toFixed(4)}`;
      faceRef.current?.setTilt(holding ? CLIMBER.face.tilt : 0); // 줄을 잡는 순간 머리가 기운다 (CSS가 짧게 이어 준다)
      if (!st.shown) {
        root.style.visibility = "visible";
        st.shown = true;
      }

      faceRef.current?.update(
        {
          eyeX: x + CLIMBER.face.x * w + (dx * w) / M.baseW,
          eyeY: y + CLIMBER.face.y * hImg + (dy * w) / M.baseW,
          velocity: vel,
          side,
          down: arrived ? 1 : 0,
          happy: arrived && st.dropped && now - st.droppedAt > 900 && now - st.droppedAt < 3800,
          pointer,
        },
        now,
        dt,
      );

      // 줄: 글자 아래의 시작점(매듭)에서 윗손까지. 사원증이 떨어진 뒤에는 정주에서 사원증 줄 머리까지도 이어진다.
      const y0 = M.ropeStart - S;
      const handY = y + hand * hImg;
      const ropeW = Math.max(3, CLIMBER.ropeW * w);
      const liveD = holding && handY > y0 + 1 ? `M${ropeX.toFixed(1)} ${y0.toFixed(1)}L${ropeX.toFixed(1)} ${handY.toFixed(1)}` : "";
      if (knot) {
        // 줄이 걸려 있는 매듭. 정주가 줄을 잡은 동안만 보인다.
        knot.setAttribute("cx", ropeX.toFixed(1));
        knot.setAttribute("cy", y0.toFixed(1));
        knot.setAttribute("r", (ropeW * 1.5).toFixed(2));
        knot.style.opacity = holding ? "1" : "0";
      }
      const t1 = M.cardTop - S + 1;
      const sameLine = Math.abs(ropeX - M.cardCx) < 1;
      const trailD = holding && st.dropped && sameLine && t1 > y + figBot - 2 ? `M${ropeX.toFixed(1)} ${handY.toFixed(1)}L${ropeX.toFixed(1)} ${t1.toFixed(1)}` : "";
      live.forEach((p) => p.setAttribute("d", liveD));
      trail.forEach((p) => p.setAttribute("d", trailD));
      strands.forEach((p) => (p.style.strokeWidth = `${(ropeW * Number(p.dataset.k)).toFixed(2)}px`));
    };

    measure();
    descent.set({ active: true, revealed: 0, passed: 0, dropped: false });

    // 처음 들어왔을 때: 정주가 살짝 떠오르며 나타난다
    let introTimer = 0;
    if (window.scrollY < 10) {
      root.classList.add("climber--intro");
      introTimer = window.setTimeout(() => root.classList.remove("climber--intro"), 1200);
    } else {
      // 이미 내려와 있는 위치에서 열렸으면 줄을 잡은 상태로 시작한다
      st.grab = true;
      st.g = 1;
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
          <circle className="rope__knot" />
        </g>
      </svg>
      <div className="climber" ref={rootRef} aria-hidden="true">
        <div className="climber__drop">
          <div className="climber__pose" ref={poseRef} style={POSE_ORIGIN}>
          <div className="climber__swing" ref={swingRef}>
            <div className="climber__box" onPointerDown={() => pokeRef.current()}>
              <img
                className="climber__frame climber__stand"
                ref={(el) => {
                  frameRefs.current.stand = el;
                }}
                src={CLIMBER.stand.src}
                style={STAND_STYLE}
                alt=""
                draggable={false}
              />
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
      </div>
    </>
  );
}

/** 움직이지 않는 정주. 동작 줄이기 설정에서 히어로 자리에 그대로 서 있다 (줄 없이, 웃는 얼굴). */
export function ClimberStill() {
  return (
    <div className="climber-still" style={POSE_ORIGIN} aria-hidden="true">
      <div className="climber__box">
        <img className="climber__frame climber__stand is-on" src={CLIMBER.stand.src} style={STAND_STYLE} alt="" />
        <MascotFace />
      </div>
    </div>
  );
}
