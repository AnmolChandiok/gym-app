import type { Metadata } from "next";
import Dashboard from "@/components/Dashboard";

export const metadata: Metadata = { title: "Notifications · Gym" };

export default function Page() {
  return <Dashboard />;
}
