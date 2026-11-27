import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Coach" };

export default function Page() {
  return (
    <RouteStub
      title="Coach"
      icon={<MessageCircle />}
      summary="Ask questions about your training, grounded in your own data."
      back="/app"
    />
  );
}
