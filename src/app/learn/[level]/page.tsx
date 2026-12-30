import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Workspace } from "@/components/Workspace";
import { findLevel, levels } from "@/curriculum";

type Props = { params: Promise<{ level: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => levels.map((l) => ({ level: l.id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const level = findLevel((await params).level);
  return { title: level?.title, description: level?.summary };
}

export default async function Page({ params }: Props) {
  const { level } = await params;
  if (!findLevel(level)) notFound();
  return <Workspace key={level} levelId={level} />;
}
