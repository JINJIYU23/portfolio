import { useRef, type CSSProperties } from "react";
import Aurora from "../components/Aurora";
import Climber, { ClimberStill } from "../components/Climber";
import TextType from "../components/TextType";
import Main from "../components/Main";
import Nav from "../components/Nav";
import useReducedMotion from "../hooks/useReducedMotion";

const GREETINGS = ["Hello, World!", "안녕하세요! 프론트엔드 개발자 정지유입니다."];

// Hero: centred atmospheric marquee · WebGL aurora + cursor spotlight · typed display line.
// The mascot stands here with no rope in sight. Its rope starts just below the buttons: on the first scroll it
// jumps down there and climbs down through Experience (see Climber). The hero only keeps its place (.hero__slot).
export default function Layout() {
  const heroRef = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();

  const handleMove = (e: React.MouseEvent<HTMLElement>) => {
    const el = heroRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
    el.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
  };

  return (
    <>
      <div className="hm-canvas" aria-hidden="true" />
      <div className="hm-grain" aria-hidden="true" />
      <div className="hm-page" id="top">
        <Nav />

        <header className="hero" ref={heroRef} onMouseMove={handleMove}>
          <div className="hero__aurora" aria-hidden="true">
            {!reduceMotion && (
              <Aurora
                colorStops={["#fc5185", "#3fc1c9", "#364f6b"]}
                blend={0.5}
                amplitude={0.5}
                speed={0.8}
              />
            )}
          </div>
          <div className="hero__spotlight" aria-hidden="true" />

          <div className="hm-wrap hero__inner">
            <div className="hero__stage">
              {/* The mascot's place in the hero. The moving mascot is a fixed element that starts exactly here. */}
              <div className="hero__slot" role="img" aria-label="정지유의 마스코트 정주">
                {reduceMotion && <ClimberStill />}
              </div>
            </div>
            <div className="hero__copy">
              <p className="eyebrow hero__eyebrow hm-reveal" style={{ "--i": 0 } as CSSProperties}>
                Frontend Developer · Portfolio
              </p>
              <h1 className="hero__title hm-reveal" style={{ "--i": 1 } as CSSProperties}>
                {reduceMotion ? (
                  GREETINGS[1]
                ) : (
                  <TextType
                    as="span"
                    text={GREETINGS}
                    typingSpeed={90}
                    deletingSpeed={35}
                    pauseDuration={2600}
                    textColors={["var(--color-bloom-2)", "var(--color-ink)"]}
                    showCursor
                    cursorCharacter="|"
                  />
                )}
              </h1>
              <div className="hero__actions hm-reveal" style={{ "--i": 3 } as CSSProperties}>
                <a className="cta-fill" href="#projects">
                  프로젝트 보기 ↓
                </a>
                <a
                  className="cta-outline"
                  href="https://github.com/JINJIYU23"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  GitHub ↗
                </a>
              </div>
            </div>
          </div>
        </header>

        <Main />
        {!reduceMotion && <Climber />}
      </div>
    </>
  );
}
