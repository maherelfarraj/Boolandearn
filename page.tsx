// app/assistant/page.tsx
import type { Metadata } from "next";
import { Fraunces, Albert_Sans } from "next/font/google";
import AssistantChat from "@/components/AssistantChat";

const fraunces = Fraunces({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-display",
});

const albertSans = Albert_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-body",
});

export const metadata: Metadata = {
  title: "Assistant — Book&Earn",
  description:
    "Get help with the Book&Earn platform: bookings, memberships, gift cards, POS, and loyalty rewards.",
};

// Optional: gate the whole page instead of (or in addition to) the API.
// The API route is the real security boundary — page-level gating is UX.
//
//   import { redirect } from "next/navigation";
//   const user = await getUser(); // your auth helper
//   if (!user) redirect("/signin?next=/assistant");

export default function AssistantPage() {
  return (
    <div className={`${fraunces.variable} ${albertSans.variable}`}>
      <AssistantChat />
    </div>
  );
}
