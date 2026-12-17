import { redirect } from "next/navigation";

/** Virou parte da aba Start e Pro. */
export default function Page() {
  redirect("/admin/precos");
}
