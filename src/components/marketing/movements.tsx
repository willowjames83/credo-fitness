import { MovementPhoto } from "@/components/exercises/movement-photo";
import { PHOTOS, type PhotoId } from "@/lib/movement-photos";
import { Container, Section } from "./section";

const SHOWN: { photo: PhotoId; name: string }[] = [
  { photo: "back-squat", name: "Back squat" },
  { photo: "overhead-press", name: "Overhead press" },
  { photo: "rowing", name: "Rowing" },
  { photo: "pull-up", name: "Pull-up" },
];

/** Four movements from the app's photo set, named. */
export function Movements() {
  return (
    <Section labelledBy="movements-title" className="pt-0 pb-16 md:pt-0 md:pb-20">
      <Container>
        <h2 id="movements-title" className="mk-reveal font-display display-tight text-44 text-text text-balance">
          Strong now. Strong at eighty.
        </h2>
        <ul className="mt-8 grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-4 md:gap-x-5">
          {SHOWN.map((m) => (
            <li key={m.photo} className="mk-reveal">
              <MovementPhoto photo={PHOTOS[m.photo]} className="aspect-4/5 w-full rounded-card" />
              <p className="mt-2.5 text-15 font-medium text-text">{m.name}</p>
            </li>
          ))}
        </ul>
      </Container>
    </Section>
  );
}
