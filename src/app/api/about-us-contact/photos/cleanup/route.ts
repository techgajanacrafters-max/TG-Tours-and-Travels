import { authorizeAboutPhotoRequest } from '@/lib/package-builder/about-photo-api-auth';
import { sharedAboutContactImageStore } from '@/lib/package-builder/about-contact-images';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  const { user, response } = await authorizeAboutPhotoRequest(true);
  if (response) return response;
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const result = await sharedAboutContactImageStore.retryCleanup(user);
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error(
      'About Us photo cleanup retry failed:',
      error instanceof Error ? error.message : 'Unknown error',
    );
    return Response.json(
      { error: 'Could not retry the pending About Us photo cleanup.' },
      { status: 500 },
    );
  }
}
