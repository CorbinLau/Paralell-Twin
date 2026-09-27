import { notFound } from "next/navigation";
import ConversationSlice1Review from "./ConversationSlice1Review";

export const dynamic = "force-dynamic";

export default function ConversationSlice1ReviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <ConversationSlice1Review />;
}