import { redirect } from "next/navigation";
import { backendMode } from "@/lib/config";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  // Local mode has a single on-device user and no sign-in.
  if (backendMode() === "local") redirect("/");
  return <LoginForm />;
}
