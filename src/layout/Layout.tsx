import { useEffect, useRef, type CSSProperties } from "react";
import Aurora from "../components/Aurora";
import Climber, { ClimberStill } from "../components/Climber";
import TextType from "../components/TextType";
import Main from "../components/Main";
import Nav from "../components/Nav";
import useReducedMotion from "../hooks/useReducedMotion";

const GREETINGS = ["Hello, World!", "안녕하세요! 프론트엔드 개발자 정지유입니다."];

// Hero: centred atmospheric marquee · WebGL aurora + cursor spotlight · typed display line.
// The mascot hangs from the nav on a rope and climbs down through Experience as you scroll (see Climber).
// The hero only keeps its place (.hero__slot) and gets its copy out of the way as the descent starts.
export default function Layout() {
  const heroRef = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const el = heroRef.current;
    if (!el || reduceMotion) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const y = Math.min(window.scrollY, el.offsetHeight);
      // The copy sits right under the mascot: fade it and let it lag behind, so the mascot has room to come down.
      const gone = Math.min(1, Math.max(0, (y - 24) / (window.innerHeight * 0.15)));
      el.style.setProperty("--copy", gone.toFixed(3));
      el.style.setProperty("--copy-y", `${(y * 0.55).toFixed(1)}px`);
      el.toggleAttribute("data-copy-gone", gone > 0.95);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
      el.style.removeProperty("--copy");
      el.style.removeProperty("--copy-y");
      el.removeAttribute("data-copy-gone");
    };
  }, [reduceMotion]);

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
              <div className="hero__slot" role="img" aria-label="줄에 매달려 손을 흔드는 정지유의 마스코트 정주">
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
