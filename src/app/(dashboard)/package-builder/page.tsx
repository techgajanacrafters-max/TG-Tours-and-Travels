import { requireModule } from "@/lib/auth/session";
import { PackageBuilderView } from "@/components/package-builder/package-builder-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Package Builder | TG Tours and Travels Admin",
  description: "Interactive Tour Package PDF Generator and Brochure Builder for TG Tours and Travels",
};

export default async function PackageBuilderPage() {
  await requireModule("package-builder");

  return <PackageBuilderView />;
}
