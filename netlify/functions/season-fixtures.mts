// Serves the latest season fixture JSON written by fd-sync.
// Public read of fixture lists only. The API key never leaves fd-sync.

import { getStore } from "@netlify/blobs";
import { FD_KEY, FD_STORE } from "../lib/footballData";

export default async () => {
  try {
    const store = getStore(FD_STORE);
    const data = await store.get(FD_KEY, { type: "json" });
    if (!data) {
      return Response.json({ fixtures: [], fixtureCount: 0, source: "empty" }, { status: 404 });
    }
    return Response.json(data, {
      headers: { "Cache-Control": "public, max-age=300" },
    });
  } catch (err) {
    return Response.json(
      { fixtures: [], error: err instanceof Error ? err.message : "unavailable" },
      { status: 503 },
    );
  }
};
