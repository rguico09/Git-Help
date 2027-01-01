import type { Metadata } from "next";
import { Workspace } from "@/components/Workspace";

export const metadata: Metadata = { title: "Sandbox", description: "Try any git command in a practice repository, watch what it does, and undo it if it goes wrong." };

export default function Page() {
  return <Workspace />;
}
