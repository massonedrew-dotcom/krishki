import { redirect } from "next/navigation";
import { getAdmin } from "../session";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await getAdmin()) redirect("/admin");
  return <LoginForm />;
}
