import { authorizeAboutPhotoRequest } from '@/lib/package-builder/about-photo-api-auth';
import {
  AboutContactImageError,
  sharedAboutContactImageStore,
  validateAboutContactImage,
} from '@/lib/package-builder/about-contact-images';
import {
  isAboutPhotoSlotId,
  MAX_ABOUT_PHOTO_BYTES,
} from '@/lib/package-builder/about-photo-slots';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ slotId: string }>;
};

function errorResponse(error: unknown): Response {
  if (error instanceof AboutContactImageError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error(
    'About Us image request failed:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  return Response.json({ error: 'Could not complete the About Us image request.' }, { status: 500 });
}

async function readRequestBody(request: Request): Promise<Buffer> {
  const reader = request.body?.getReader();
  if (!reader) throw new AboutContactImageError('Image file is required.', 400);

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_ABOUT_PHOTO_BYTES) {
      await reader.cancel();
      throw new AboutContactImageError('Image must be no larger than 8 MB.', 413);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function GET(_request: Request, context: RouteContext) {
  const { response } = await authorizeAboutPhotoRequest(false);
  if (response) return response;

  try {
    const { slotId } = await context.params;
    if (!isAboutPhotoSlotId(slotId)) {
      throw new AboutContactImageError('Invalid About Us photo slot.', 400);
    }
    const image = await sharedAboutContactImageStore.getPhoto(slotId);
    const body = new ArrayBuffer(image.bytes.byteLength);
    new Uint8Array(body).set(image.bytes);
    return new Response(body, {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Length': String(image.bytes.byteLength),
        'Content-Type': image.contentType,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: Request, context: RouteContext) {
  const { user, response } = await authorizeAboutPhotoRequest(true);
  if (response) return response;
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const { slotId } = await context.params;
    if (!isAboutPhotoSlotId(slotId)) {
      throw new AboutContactImageError('Invalid About Us photo slot.', 400);
    }

    const operation = request.headers.get('x-image-operation');
    if (operation !== 'add' && operation !== 'replace') {
      throw new AboutContactImageError('Invalid image operation.', 400);
    }
    const contentType = (request.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const contentLength = Number(request.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > MAX_ABOUT_PHOTO_BYTES) {
      throw new AboutContactImageError('Image must be no larger than 8 MB.', 413);
    }

    let fileName: string;
    try {
      fileName = decodeURIComponent(request.headers.get('x-file-name') || 'image');
    } catch {
      throw new AboutContactImageError('Invalid image file name.', 400);
    }

    const bytes = await readRequestBody(request);
    validateAboutContactImage(bytes, contentType);
    const result = await sharedAboutContactImageStore.addOrReplace(
      slotId,
      operation,
      bytes,
      contentType,
      fileName,
      user,
    );
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { user, response } = await authorizeAboutPhotoRequest(true);
  if (response) return response;
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const { slotId } = await context.params;
    if (!isAboutPhotoSlotId(slotId)) {
      throw new AboutContactImageError('Invalid About Us photo slot.', 400);
    }
    const result = await sharedAboutContactImageStore.remove(slotId, user);
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return errorResponse(error);
  }
}
