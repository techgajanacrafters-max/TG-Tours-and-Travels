import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireModule } from "@/lib/auth/session";
import { getBrochurePackage } from "@/lib/data/brochure-packages";
import { PackageBuilderView } from "@/components/package-builder/package-builder-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Edit Package | Package Builder | TG Tours and Travels",
  description: "Edit a saved tour package brochure and export as A4 PDF.",
};

export default async function EditPackageBuilderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireModule("package-builder");
  const { id } = await params;
  const pkg = await getBrochurePackage(id);

  if (!pkg) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <h2 className="text-lg font-semibold text-slate-800">Package not found</h2>
        <p className="mt-1 text-sm text-slate-500">
          The requested package could not be found in Firestore or has been deleted.
        </p>
        <Link
          href="/package-builder"
          className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft size={15} /> Back to Package Builder
        </Link>
      </div>
    );
  }

  return <PackageBuilderView mode="edit" packageId={id} initialData={pkg.data} />;
}
