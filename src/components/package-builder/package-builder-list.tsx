'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Pencil, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { deleteBrochurePackage } from '@/actions/brochure-packages';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { BrochurePackageSummary } from '@/lib/data/brochure-packages';

function formatUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PackageBuilderList({
  packages,
  initialError = null,
}: {
  packages: BrochurePackageSummary[];
  initialError?: string | null;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<BrochurePackageSummary | null>(null);

  const filteredPackages = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    if (!q) return packages;
    return packages.filter((pkg) => {
      const name = (pkg.name || '').toLocaleLowerCase();
      const dest = (pkg.destination || '').toLocaleLowerCase();
      return name.includes(q) || dest.includes(q);
    });
  }, [packages, query]);

  if (initialError) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-center">
        <p className="text-sm font-medium text-destructive">{initialError}</p>
        <Button type="button" variant="outline" className="mt-3" onClick={() => router.refresh()}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="space-y-2">
          <Label htmlFor="package-search-query">Package or destination</Label>
          <div className="relative">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="package-search-query"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by package name or destination"
              className="pl-9"
            />
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={!query.trim()}
          onClick={() => setQuery('')}
        >
          <X className="mr-2 size-4" /> Clear
        </Button>
      </div>

      {packages.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center sm:p-12">
          <h2 className="text-lg font-semibold">No packages yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Create your first tour package brochure and export it as an A4 PDF.
          </p>
          <Link href="/package-builder/new" className={`${buttonVariants()} mt-4`}>
            Create your first package
          </Link>
        </div>
      ) : filteredPackages.length === 0 ? (
        <p className="rounded-lg border p-8 text-center text-sm text-muted-foreground">
          No packages match your search.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 text-sm text-muted-foreground">
            <span>
              Showing {filteredPackages.length} of {packages.length} packages
            </span>
          </div>
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead className="bg-muted/70 text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Package Name</th>
                <th className="px-4 py-3 font-medium">Destination</th>
                <th className="px-4 py-3 font-medium">Duration</th>
                <th className="px-4 py-3 font-medium">Last Updated</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredPackages.map((pkg) => (
                <tr key={pkg.id} className="hover:bg-muted/40">
                  <td className="px-4 py-3 font-medium">
                    <Link
                      href={`/package-builder/${pkg.id}/edit`}
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {pkg.name || 'Untitled Package'}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{pkg.destination || '—'}</td>
                  <td className="px-4 py-3">{pkg.duration || '—'}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {formatUpdatedAt(pkg.updatedAt || pkg.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <Link
                        href={`/package-builder/${pkg.id}/edit`}
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      >
                        <Pencil className="mr-1.5 size-3.5" /> Edit
                      </Link>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setDeleteTarget(pkg)}
                      >
                        <Trash2 className="mr-1.5 size-3.5" /> Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete saved package?"
        description={
          deleteTarget
            ? `"${deleteTarget.name || 'Untitled Package'}" will be permanently removed from Firestore.`
            : ''
        }
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleteTarget) return;
          const res = await deleteBrochurePackage(deleteTarget.id);
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          toast.success('Package deleted');
          setDeleteTarget(null);
          router.refresh();
        }}
      />
    </div>
  );
}
