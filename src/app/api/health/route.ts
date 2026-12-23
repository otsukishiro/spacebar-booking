export const dynamic = "force-dynamic";

/** Used by the container health check and by CI to see which release is live. */
export function GET() {
  return Response.json(
    { status: "ok", version: process.env.APP_VERSION ?? "dev" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
