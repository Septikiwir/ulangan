import { subscribePortalEvents } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawClassId = url.searchParams.get("classId");
  const classId = rawClassId ? Number(rawClassId) : null;
  const encoder = new TextEncoder();

  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      const sendEvent = (eventName: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // stream already closed
        }
      };

      sendEvent("connected", { serverTime: new Date().toISOString() });

      const unsubscribe = subscribePortalEvents((ev) => {
        if (
          classId &&
          Number.isInteger(classId) &&
          ev.classIds &&
          ev.classIds.length > 0 &&
          !ev.classIds.includes(classId)
        ) {
          return;
        }
        sendEvent(ev.type, ev);
      });

      const heartbeat = setInterval(() => {
        sendEvent("heartbeat", { serverTime: new Date().toISOString() });
      }, 25_000);

      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
      };

      request.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // ignore
        }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
