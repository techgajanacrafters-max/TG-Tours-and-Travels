import { requireModule } from "@/lib/auth/session";
import { PackageBuilderView } from "@/components/package-builder/package-builder-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Create Package | Package Builder | TG Tours and Travels",
  description: "Create a new tour package brochure and export as A4 PDF.",
};

export default async function NewPackageBuilderPage() {
  await requireModule("package-builder");

  return <PackageBuilderView mode="create" />;
}
