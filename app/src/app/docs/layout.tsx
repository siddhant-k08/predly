import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { DocsFrame } from "./docs-frame";
import "./docs.css";

export default async function DocsLayout({ children }: { children: ReactNode }) {
  const theme = (await cookies()).get("docs-theme")?.value;
  return <DocsFrame initiallyDark={theme === "dark"}>{children}</DocsFrame>;
}
