import type { Metadata } from "next";
import { LibraryScreen } from "@/components/exercises/library-screen";

export const metadata: Metadata = { title: "Exercises" };

export default function Page() {
  return <LibraryScreen />;
}
