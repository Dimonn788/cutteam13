import { createFileRoute } from "@tanstack/react-router";
import { handleLead, methodNotAllowed } from "../../lib/leads.server";
export const Route = createFileRoute("/api/lead")({
  server: {
    handlers: {
      POST: ({ request }) => handleLead(request),
      GET: methodNotAllowed,
      PUT: methodNotAllowed,
      PATCH: methodNotAllowed,
      DELETE: methodNotAllowed,
      OPTIONS: methodNotAllowed,
      HEAD: methodNotAllowed,
    },
  },
});
