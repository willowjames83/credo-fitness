import type { Metadata } from "next";
import { Screen } from "@/components/app/screen";
import { ProfileScreen } from "@/components/you/profile-form";

export const metadata: Metadata = { title: "Profile" };

export default function Page() {
  return (
    <Screen>
      <ProfileScreen />
    </Screen>
  );
}
