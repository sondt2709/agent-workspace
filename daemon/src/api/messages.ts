// The message route of the local API (add-desktop-app-shell): a person sends a message to the
// running session of a task. The route calls the workspace service. It is a person route: an
// agent sends its messages with the agent route `POST /v1/sessions/{session}/message`.
import {
  errorReplies,
  sendMessageBody,
  taskParams,
  taskWriteReply,
  uploadQuery,
  uploadReply,
  wsParams,
} from "@aw/client/schemas";
import { MAX_ATTACHMENT_BYTES } from "@aw/schema";
import type { FastifyInstance, RawServerDefault } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Logger } from "../log.ts";
import type { Daemon } from "../service/daemon.ts";

export function registerMessageRoutes(
  app: FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse, Logger>,
  daemon: Daemon,
): void {
  const api = app.withTypeProvider<ZodTypeProvider>();
  api.post(
    "/v1/workspaces/:ws/tasks/:task/messages",
    {
      // A message of the person: a session caller gets 403 refused (add-mcp-server, decision 5).
      config: { access: "person" },
      schema: {
        tags: ["tasks"],
        operationId: "sendMessage",
        summary: "Send a message to the running session of the task (event message.sent)",
        params: taskParams,
        body: sendMessageBody,
        response: { 201: taskWriteReply, ...errorReplies },
      },
    },
    async (request, reply) => {
      const ws = request.params.ws;
      const result = await daemon
        .workspace(ws === "-" ? undefined : ws)
        .sendMessage(request.params.task, request.body.text, request.body.attachments);
      void reply.code(201);
      return result as never;
    },
  );

  // The raw bytes of one image (openspec image-attachments). The route limit is the image limit;
  // a larger body gets 413 before awd reads it. Other routes keep their 1 MiB limit.
  app.addContentTypeParser(
    /^image\//,
    { parseAs: "buffer", bodyLimit: MAX_ATTACHMENT_BYTES },
    (_request, body, done) => done(null, body),
  );
  api.post(
    "/v1/workspaces/:ws/attachments",
    {
      config: { access: "person" },
      bodyLimit: MAX_ATTACHMENT_BYTES,
      schema: {
        tags: ["tasks"],
        operationId: "uploadAttachment",
        summary:
          "Keep one image for 1 h (PNG, JPEG, WebP or GIF, at most 2.5 MiB). Create task, send message and Inbox ask take its id",
        params: wsParams,
        querystring: uploadQuery,
        response: { 200: uploadReply, ...errorReplies },
      },
    },
    async (request) => {
      const ws = request.params.ws;
      const body = request.body;
      const bytes = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
      const type = (request.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
      const result = await daemon
        .workspace(ws === "-" ? undefined : ws)
        .putUpload(bytes, type, request.query.name);
      return result as never;
    },
  );
}
