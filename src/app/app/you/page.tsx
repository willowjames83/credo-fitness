import type { Metadata } from "next";
import { Screen } from "@/components/app/screen";
import { YouHub } from "@/components/you/you-hub";
import pkg from "../../../../package.json";

export const metadata: Metadata = { title: "You" };

export default function Page() {
  return (
    <Screen>
      <YouHub version={pkg.version} />
    </Screen>
  );
}
