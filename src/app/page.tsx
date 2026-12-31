import type { Metadata } from "next";
import { WorldGame } from "@/components/sites/super-f1/WorldGame";

export const metadata: Metadata = {
  title: "MeyMey Racing: races in La Guaira",
  description: "Pick one of twelve characters, build a race car part by part and race eleven bots around La Guaira, Venezuela.",
};

export default function RacingPage() {
  return <main><WorldGame /></main>;
}