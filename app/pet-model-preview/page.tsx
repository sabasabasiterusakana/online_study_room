import { notFound } from "next/navigation";
import PetModelPreview from "../pet-model-preview";

export default function PetModelPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <PetModelPreview />;
}
