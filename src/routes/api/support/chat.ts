import { createFileRoute } from "@tanstack/react-router";
import {
  handleSupportChatRequest,
  supportChatMethodNotAllowed,
} from "../../../lib/support-chat.server";

export const Route = createFileRoute("/api/support/chat")({
  server: {
    handlers: {
      GET: ({ request }) => handleSupportChatRequest(request),
      POST: ({ request }) => handleSupportChatRequest(request),
      PUT: supportChatMethodNotAllowed,
      PATCH: supportChatMethodNotAllowed,
      DELETE: supportChatMethodNotAllowed,
      OPTIONS: supportChatMethodNotAllowed,
      HEAD: supportChatMethodNotAllowed,
    },
  },
});
