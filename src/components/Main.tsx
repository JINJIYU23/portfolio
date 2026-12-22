import Contact from "./Contact";
import Experience from "./Experience";
import Moto from "./Moto";
import Projects from "./Projects";
import Skills from "./Skills";
import Work from "./Work";

// Section order: Experience (the mascot climbs down its rope) → About (the mascot drops the ID card off the end)
// → Skills → Work (실무, 프로젝트보다 앞) → Projects → Contact (pinned "and counting." → "Let's build…" hand-off)
export default function Main() {
  return (
    <main>
      <Experience />
      <Moto />
      <Skills />
      <Work />
      <Projects />
      <Contact />
    </main>
  );
}
