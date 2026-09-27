import { notFound } from "next/navigation";
import BrandLab from "./BrandLab";

export const dynamic = "force-dynamic";

export default function BrandLabPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <BrandLab />;
}