import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Mijn dossiers | Caronix",
  robots: { index: false, follow: false, nocache: true },
};

export default function KlantLayout({ children }: { children: React.ReactNode }) {
  return children;
}
