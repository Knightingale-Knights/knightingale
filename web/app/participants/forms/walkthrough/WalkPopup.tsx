"use client";
import { useRouter } from "next/navigation";
import { FormPopup } from "@/app/carer/FormPopup";

/** The carer's popup in the walkthrough: OK moves to the next step. */
export function WalkPopup({ item, next }: { item: { shift: string; title: string; text: string }; next: string }) {
  const router = useRouter();
  return <FormPopup items={[item]} onClose={() => router.push(next)} />;
}
