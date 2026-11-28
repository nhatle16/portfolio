import { About } from "@/components/About";
import { Contact } from "@/components/Contact";
import { Experience } from "@/components/Experience";
import { Hero } from "@/components/Hero";
import { Projects } from "@/components/Projects";
import { Skills } from "@/components/Skills";
import { SpaceShooter } from "@/components/SpaceShooter";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4">
      <Hero />
      <About />
      <Projects />
      <Experience />
      <Skills />
      <Contact />
      <SpaceShooter />
    </main>
  );
}
