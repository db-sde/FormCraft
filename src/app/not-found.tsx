import type { Metadata } from "next";
import { AppNotFound } from "@/components/shared/app-not-found";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return <AppNotFound />;
}
