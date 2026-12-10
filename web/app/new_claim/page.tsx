import { redirect } from "next/navigation";

export default function LegacyClaimPage() {
  redirect("/claims/new");
}
