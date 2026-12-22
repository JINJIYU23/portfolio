import { forwardRef, useId, useImperativeHandle, useRef, type CSSProperties } from "react";
import { CLIMBER } from "../data/climber";

/** 얼굴 그림의 기준 크기와, 두 눈의 가운데 위치 (이 점을 머리 위의 같은 점에 맞춰 얹는다) */
const VIEW = { w: 480, h: 533, eyeX: 243.5, eyeY: 148.25 };

export interface FaceInput {
  /** 눈의 화면 위치 (px) */
  eyeX: number;
  eyeY: number;
  /** 스크롤 속도 (px/s, 아래로 +) */
  velocity: number;
  /** 옆에 있는 경험 카드 쪽: -1 왼쪽, 1 오른쪽, 0 없음 */
  side: -1 | 0 | 1;
  /** 아래를 내려다보는 정도 0..1 */
  down: number;
  /** 눈웃음 */
  happy: boolean;
  /** 커서 위치와 마지막으로 움직인 시각 */
  pointer: { x: number; y: number; at: number };
}

export interface MascotFaceHandle {
  /** 매 프레임 호출. now는 performance.now() 기준 ms, dt는 초. */
  update(input: FaceInput, now: number, dt: number): void;
  blink(now: number): void;
  /** 입을 "오"로 (ms) */
  surprise(now: number, ms: number): void;
  /** 잠깐 눈웃음 (ms) */
  cheer(now: number, ms: number): void;
  /** 머리 기울기(도). 서 있을 땐 0, 줄을 잡으면 그림의 머리 각도만큼 기운다. */
  setTilt(deg: number): void;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** 정주의 머리 위에 얼굴을 얹는 자리. 머리가 기울면 두 눈의 가운데를 축으로 같이 돈다 (setTilt). */
const PLACEMENT: CSSProperties = {
  width: `${VIEW.w * CLIMBER.face.k * 100}%`,
  height: `${VIEW.h * CLIMBER.face.k * CLIMBER.aspect * 100}%`,
  left: `${(CLIMBER.face.x - VIEW.eyeX * CLIMBER.face.k) * 100}%`,
  top: `${(CLIMBER.face.y - VIEW.eyeY * CLIMBER.face.k * CLIMBER.aspect) * 100}%`,
  transformOrigin: `${(VIEW.eyeX / VIEW.w) * 100}% ${(VIEW.eyeY / VIEW.h) * 100}%`,
};

/**
 * 정주의 살아있는 얼굴. 그림의 얼굴 자리는 비워 두고 눈·입을 여기서 그려서 깜빡임, 시선, 표정을 만든다.
 * 가만히 두면 기본 웃는 얼굴이고, update()를 매 프레임 불러 주면 움직인다.
 */
const MascotFace = forwardRef<MascotFaceHandle>(function MascotFace(_, ref) {
  const uid = useId().replace(/:/g, ""); // url(#…) 참조에 쓰므로 콜론을 뺀다
  const svgRef = useRef<SVGSVGElement>(null);
  const eyesRef = useRef<SVGGElement>(null);
  const mouthRef = useRef<SVGGElement>(null);
  const ballRefs = useRef<(SVGGElement | null)[]>([]);
  const s = useRef({ gx: 0, gy: 0, blinkAt: 1400, blinkStart: -1, mouthUntil: 0, cheerUntil: 0, tilt: 0 });

  useImperativeHandle(ref, () => ({
    update(o, now, dt) {
      const f = s.current;
      // 시선: 빠르게 움직일 땐 가는 방향, 옆에 카드가 있으면 그 카드, 아니면 커서를 본다
      let tx = 0;
      let ty = 0;
      if (Math.abs(o.velocity) > 260) ty = clamp(o.velocity / 900, -1, 1) * 5;
      else if (o.side) {
        tx = o.side * 10;
        ty = 1.5;
      } else if (now - o.pointer.at < 2400) {
        const dx = o.pointer.x - o.eyeX;
        const dy = o.pointer.y - o.eyeY;
        const d = Math.hypot(dx, dy) || 1;
        const reach = clamp(d / 200);
        tx = (dx / d) * 7 * reach;
        ty = (dy / d) * 5 * reach;
      }
      if (o.down) {
        tx *= 1 - o.down;
        ty = Math.max(ty, 6.5 * o.down);
      }
      // 머리가 기울어 있으면, 화면 기준 방향을 얼굴 기준 방향으로 돌려 준다
      const a = (-f.tilt * Math.PI) / 180;
      const lx = tx * Math.cos(a) - ty * Math.sin(a);
      const ly = tx * Math.sin(a) + ty * Math.cos(a);
      const k = 1 - Math.exp(-dt * 11);
      f.gx += (lx - f.gx) * k;
      f.gy += (ly - f.gy) * k;
      eyesRef.current?.setAttribute("transform", `translate(${f.gx.toFixed(2)} ${f.gy.toFixed(2)})`);
      mouthRef.current?.setAttribute("transform", `translate(${(f.gx * 0.45).toFixed(2)} ${(f.gy * 0.45).toFixed(2)})`);

      // 깜빡임: 몇 초에 한 번, 가끔 두 번 연달아
      let lid = 1;
      if (f.blinkStart < 0 && now >= f.blinkAt) f.blinkStart = now;
      if (f.blinkStart >= 0) {
        const p = (now - f.blinkStart) / 140;
        if (p >= 1) {
          f.blinkStart = -1;
          f.blinkAt = now + (Math.random() < 0.2 ? 170 : 2400 + Math.random() * 3200);
        } else lid = 1 - 0.93 * Math.sin(Math.PI * p);
      }
      ballRefs.current.forEach((b) => {
        if (b) b.style.transform = `scaleY(${lid.toFixed(3)})`;
      });

      const happy = o.happy || now < f.cheerUntil;
      const svg = svgRef.current;
      if (svg) {
        svg.dataset.mood = happy ? "happy" : "";
        svg.dataset.mouth = !happy && (Math.abs(o.velocity) > 1500 || now < f.mouthUntil) ? "o" : "";
      }
    },
    blink(now) {
      s.current.blinkStart = now;
    },
    surprise(now, ms) {
      s.current.mouthUntil = now + ms;
    },
    cheer(now, ms) {
      s.current.cheerUntil = now + ms;
    },
    setTilt(deg) {
      if (deg === s.current.tilt) return;
      s.current.tilt = deg;
      if (svgRef.current) svgRef.current.style.rotate = `${deg.toFixed(2)}deg`;
    },
  }));

  const eyeFill = `${uid}-eye`;
  const blurS = `${uid}-b2`;
  const blurL = `${uid}-b5`;
  const ink = "#3a2023";
  const ao = "#e23a80"; // 눈·입 둘레의 옅은 그늘 (몸에 박혀 보이게)

  return (
    <svg ref={svgRef} className="mface" style={PLACEMENT} viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} aria-hidden="true">
      <defs>
        <radialGradient id={eyeFill} cx="40%" cy="36%" r="75%">
          <stop offset="0" stopColor="#4b3136" />
          <stop offset="1" stopColor="#2a161a" />
        </radialGradient>
        <filter id={blurS} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
        <filter id={blurL} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="4.5" />
        </filter>
      </defs>
      <g ref={mouthRef}>
        <path className="mface__smile" d="M207 174 Q245 218 283 174" fill="none" stroke={ao} strokeWidth="13" strokeLinecap="round" opacity="0.45" filter={`url(#${blurL})`} />
        <path className="mface__smile" d="M207 171 Q245 214 283 171" fill="none" stroke={ink} strokeWidth="9.5" strokeLinecap="round" />
        <path className="mface__smile" d="M212 172.5 Q245 206 278 172.5" fill="none" stroke="#8a625c" strokeWidth="1.5" strokeLinecap="round" opacity="0.5" />
        <ellipse className="mface__o" cx="245" cy="187" rx="10.5" ry="13" fill={ink} />
      </g>
      <g ref={eyesRef}>
        <ellipse cx="187.5" cy="150.5" rx="18" ry="21.5" fill={ao} opacity="0.42" filter={`url(#${blurL})`} />
        <ellipse cx="297.5" cy="151" rx="18" ry="21.5" fill={ao} opacity="0.42" filter={`url(#${blurL})`} />
        <g
          className="mface__ball"
          ref={(el) => {
            ballRefs.current[0] = el;
          }}
        >
          <ellipse cx="188.5" cy="148" rx="14.2" ry="17.6" transform="rotate(7 188.5 148)" fill={`url(#${eyeFill})`} />
          <ellipse cx="195" cy="139" rx="4.8" ry="3.6" transform="rotate(-24 195 139)" fill="#fff5f1" opacity="0.92" filter={`url(#${blurS})`} />
        </g>
        <g
          className="mface__ball"
          ref={(el) => {
            ballRefs.current[1] = el;
          }}
        >
          <ellipse cx="298.5" cy="148.5" rx="14.2" ry="17.6" transform="rotate(-7 298.5 148.5)" fill={`url(#${eyeFill})`} />
          <ellipse cx="305" cy="139.5" rx="4.8" ry="3.6" transform="rotate(-24 305 139.5)" fill="#fff5f1" opacity="0.8" filter={`url(#${blurS})`} />
        </g>
        <path className="mface__squint" d="M174 153 Q188.5 133 203 153" fill="none" stroke={ink} strokeWidth="7.5" strokeLinecap="round" />
        <path className="mface__squint" d="M284 153.5 Q298.5 133.5 313 153.5" fill="none" stroke={ink} strokeWidth="7.5" strokeLinecap="round" />
      </g>
    </svg>
  );
});

export default MascotFace;
