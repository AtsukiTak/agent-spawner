import { Webhooks } from "@octokit/webhooks";

import { logger as defaultLogger, type Logger } from "./logger.js";

export interface GitHubWebhookRequest {
  deliveryId: string;
  eventName: string;
  signature: string;
  payload: string;
}

export interface GitHubWebhookHandler {
  receive(request: GitHubWebhookRequest): Promise<void>;
}

interface GitHubWebhookOptions {
  secret: string;
  logger?: Logger;
}

type PayloadShape = {
  action?: unknown;
  installation?: {
    id?: unknown;
  };
  repository?: {
    full_name?: unknown;
  };
};

export function createGitHubWebhookHandler(
  options: GitHubWebhookOptions,
): GitHubWebhookHandler {
  const appLogger = options.logger ?? defaultLogger;
  const webhooks = new Webhooks({ secret: options.secret });

  webhooks.onAny((event) => {
    const payload = event.payload as PayloadShape;

    appLogger.info({
      msg: "Received GitHub webhook",
      event: event.name,
      deliveryId: event.id,
      action: toOptionalString(payload.action),
      installationId: toOptionalNumber(payload.installation?.id),
      repositoryFullName: toOptionalString(payload.repository?.full_name),
    });
  });

  return {
    async receive(request) {
      await webhooks.verifyAndReceive({
        id: request.deliveryId,
        name: request.eventName,
        payload: request.payload,
        signature: request.signature,
      });
    },
  };
}

export function classifyWebhookError(error: unknown): {
  statusCode: number;
  publicMessage: string;
  logMessage: string;
} {
  const logMessage =
    error instanceof Error ? error.message : "Unknown webhook error";
  const lowered = logMessage.toLowerCase();

  if (lowered.includes("signature")) {
    return {
      statusCode: 401,
      publicMessage: "Invalid webhook signature",
      logMessage,
    };
  }

  if (error instanceof SyntaxError || lowered.includes("json")) {
    return {
      statusCode: 400,
      publicMessage: "Invalid JSON payload",
      logMessage,
    };
  }

  return {
    statusCode: 400,
    publicMessage: "Invalid webhook request",
    logMessage,
  };
}

function toOptionalString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function toOptionalNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}
