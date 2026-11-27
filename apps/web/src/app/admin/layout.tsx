import type { Metadata } from "next";
import { fontVariables } from "@/lib/fonts";
import copy from "../../../messages/admin.ru.json";
import "../globals.css";
import "./admin.css";

export const metadata: Metadata = {
  title: copy.title,
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={fontVariables}>
      <body className="admin">{children}</body>
    </html>
  );
}
