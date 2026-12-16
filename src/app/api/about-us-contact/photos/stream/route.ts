import { authorizeAboutPhotoRequest } from '@/lib/package-builder/about-photo-api-auth';
import {
  AboutContactImageError,
  sharedAboutContactImageStore,
  sharedAboutPhotoReference,
} from '@/lib/package-builder/about-contact-images';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function eventMessage(event: string, value: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`);
}

export async function GET(request: Request) {
  const { response } = await authorizeAboutPhotoRequest(false);
  if (response) return response;

  let closeStream = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let stopped = false;
      let unsubscribe: (() => void) | undefined;
      let heartbeat: ReturnType<typeof setInterval> | undefined;

      const stop = () => {
        if (stopped) return;
        stopped = true;
        if (heartbeat) clearInterval(heartbeat);
        unsubscribe?.();
        try {
          controller.close();
        } catch {
          // A disconnected EventSource can cancel its response first.
        }
      };
      closeStream = stop;

      const sendFailure = (message: string) => {
        if (stopped) return;
        try {
          controller.enqueue(eventMessage('sync-error', { error: message }));
        } catch {
          stop();
          return;
        }
        stop();
      };

      try {
        controller.enqueue(new TextEncoder().encode(`:${' '.repeat(1024)}\n\n`));
        heartbeat = setInterval(() => {
          if (stopped) return;
          try {
            controller.enqueue(new TextEncoder().encode(': keep-alive\n\n'));
          } catch {
            stop();
          }
        }, 25_000);
        unsubscribe = sharedAboutPhotoReference.onSnapshot(
          (snapshot) => {
            if (stopped) return;
            try {
              const state = sharedAboutContactImageStore.getStateFromSnapshot(snapshot);
              controller.enqueue(eventMessage('photos', state));
            } catch (error) {
              console.error(
                'About Us shared photo sync failed:',
                error instanceof Error ? error.message : 'Unknown Firestore error',
              );
              sendFailure(
                error instanceof AboutContactImageError
                  ? error.message
                  : 'Could not synchronize About Us photos.',
              );
            }
          },
          (error) => {
            console.error('About Us shared photo listener failed:', error.message);
            sendFailure('Firestore photo synchronization is unavailable.');
          },
        );
      } catch (error) {
        console.error(
          'Could not start About Us shared photo listener:',
          error instanceof Error ? error.message : 'Unknown Firestore error',
        );
        sendFailure('Could not start About Us photo synchronization.');
      }

      request.signal.addEventListener('abort', stop, { once: true });
    },
    cancel() {
      closeStream();
    },
  });

  return new Response(stream, {
    headers: {
      'Cache-Control': 'no-cache, no-transform',
      'Content-Type': 'text/event-stream; charset=utf-8',
      'X-Accel-Buffering': 'no',
    },
  });
}
