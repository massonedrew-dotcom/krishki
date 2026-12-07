import { redirect } from "next/navigation";
import { flattenMessages, type MessageTree } from "@/lib/content/overlay";
import { PRODUCT_SLUGS } from "@/lib/site";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";
import uz from "../../../messages/uz.json";
import { Editor, type EditorPage } from "./editor";
import { getAdmin } from "./session";

const PAGES: EditorPage[] = [
  { id: "home", path: "", namespaces: ["home"] },
  { id: "about", path: "/about", namespaces: ["about"] },
  { id: "products", path: "/products", namespaces: ["products"] },
  { id: "product", path: `/products/${PRODUCT_SLUGS[0]}`, namespaces: ["product"] },
  { id: "services", path: "/services", namespaces: ["services"] },
  { id: "brands", path: "/brands", namespaces: ["brands"] },
  { id: "privateLabel", path: "/private-label", namespaces: ["privateLabel"] },
  { id: "distributors", path: "/distributors", namespaces: ["distributors"] },
  { id: "suppliers", path: "/suppliers", namespaces: ["suppliers"] },
  { id: "useful", path: "/useful", namespaces: ["useful"] },
  { id: "contacts", path: "/contacts", namespaces: ["contacts"] },
  { id: "order", path: "/order", namespaces: ["order"] },
  { id: "privacy", path: "/privacy", namespaces: ["privacy"] },
  { id: "common", path: "/contacts", namespaces: ["common", "form", "meta"] },
];

export default async function AdminPage() {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  const defaults = {
    ru: flattenMessages(ru as MessageTree),
    uz: flattenMessages(uz as MessageTree),
    en: flattenMessages(en as MessageTree),
  };
  return <Editor pages={PAGES} defaults={defaults} csrfToken={admin.csrf_token} />;
}
