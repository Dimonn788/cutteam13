import { createFileRoute } from "@tanstack/react-router";
const unknownEndpoint = () => Response.json({ error: "Метод API не найден." }, { status: 404 });
export const Route = createFileRoute("/api/$")({
  server: {
    handlers: {
      GET: unknownEndpoint,
      POST: unknownEndpoint,
      PUT: unknownEndpoint,
      DELETE: unknownEndpoint,
      PATCH: unknownEndpoint,
      OPTIONS: unknownEndpoint,
    },
  },
});
