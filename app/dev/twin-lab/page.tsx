import { notFound } from "next/navigation";
import TwinConversationLab from "./TwinConversationLab";
import "./twin-lab.css";

export const dynamic = "force-dynamic";

export default function TwinConversationLabPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <TwinConversationLab />;
}