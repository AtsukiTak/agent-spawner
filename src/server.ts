import "dotenv/config";

import express, { type Request, type Response } from "express";
import { pathToFileURL } from "node:url";

import {
  type GitHubWebhookHandler,
  classifyWebhookError,
  createGitHubWebhookHandler,
} from "./githubWebhook.js";
import { logger, type Logger } from "./logger.js";

const DEFAULT_PORT = 3000;

export interface CreateAppOptions {
  secret: string;
  logger?: Logger;
}

export interface WebhookHttpRequest {
  contentType: string | null;
  body: unknown;
  headers: {
    eventName?: string;
    deliveryId?: string;
    signature?: string;
  };
}

export interface WebhookHttpResponse {
  statusCode: number;
  body: {
    ok: boolean;
    error?: string;
  };
}

export function createApp(options: CreateAppOptions) {
  const app = express();
  const appLogger = options.logger ?? logger;
  const webhookHandler = createGitHubWebhookHandler({
    secret: options.secret,
    logger: appLogger,
  });

  app.get("/healthz", (_request, response) => {
    const healthResponse = createHealthResponse();
    response.status(healthResponse.statusCode).json(healthResponse.body);
  });

  app.post(
    "/webhooks/github",
    express.raw({ type: "*/*", limit: "1mb" }),
    async (request: Request, response: Response) => {
      const webhookResponse = await processGitHubWebhookRequest(
        {
          contentType: request.header("content-type") ?? null,
          body: request.body,
          headers: {
            eventName: request.header("x-github-event") ?? undefined,
            deliveryId: request.header("x-github-delivery") ?? undefined,
            signature: request.header("x-hub-signature-256") ?? undefined,
          },
        },
        {
          webhookHandler,
          logger: appLogger,
        },
      );

      response.status(webhookResponse.statusCode).json(webhookResponse.body);
    },
  );

  return app;
}

export async function processGitHubWebhookRequest(
  request: WebhookHttpRequest,
  options: {
    webhookHandler: GitHubWebhookHandler;
    logger: Logger;
  },
): Promise<WebhookHttpResponse> {
  if (!isJsonContentType(request.contentType)) {
    return {
      statusCode: 400,
      body: {
        ok: false,
        error: "Expected application/json content type",
      },
    };
  }

  if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
    return {
      statusCode: 400,
      body: {
        ok: false,
        error: "Missing request body",
      },
    };
  }

  const { eventName, deliveryId, signature } = request.headers;
  if (!eventName || !deliveryId || !signature) {
    return {
      statusCode: 400,
      body: {
        ok: false,
        error: "Missing required GitHub webhook headers",
      },
    };
  }

  try {
    await options.webhookHandler.receive({
      deliveryId,
      eventName,
      signature,
      payload: request.body.toString("utf8"),
    });

    return {
      statusCode: 200,
      body: {
        ok: true,
      },
    };
  } catch (error) {
    const classified = classifyWebhookError(error);
    options.logger.error({
      msg: "Failed to process GitHub webhook",
      event: eventName,
      deliveryId,
      statusCode: classified.statusCode,
      error: classified.logMessage,
    });

    return {
      statusCode: classified.statusCode,
      body: {
        ok: false,
        error: classified.publicMessage,
      },
    };
  }
}

export function createHealthResponse(): WebhookHttpResponse {
  return {
    statusCode: 200,
    body: {
      ok: true,
    },
  };
}

export function readConfigFromEnv(env: NodeJS.ProcessEnv = process.env): {
  port: number;
  secret: string;
} {
  const secret = env.GITHUB_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error("GITHUB_WEBHOOK_SECRET is required");
  }

  const portValue = env.PORT;
  const parsedPort = portValue ? Number.parseInt(portValue, 10) : DEFAULT_PORT;
  if (Number.isNaN(parsedPort) || parsedPort <= 0) {
    throw new Error("PORT must be a positive integer");
  }

  return {
    port: parsedPort,
    secret,
  };
}

export async function startServer() {
  const config = readConfigFromEnv();
  const app = createApp({ secret: config.secret, logger });

  return new Promise<void>((resolve) => {
    app.listen(config.port, () => {
      logger.info({
        msg: "GitHub webhook server listening",
        port: config.port,
      });
      resolve();
    });
  });
}

const isDirectExecution =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  startServer().catch((error: unknown) => {
    logger.error({
      msg: "Failed to start GitHub webhook server",
      error: error instanceof Error ? error.message : "Unknown startup error",
    });
    process.exitCode = 1;
  });
}

function isJsonContentType(contentType: string | null): boolean {
  return (
    typeof contentType === "string" &&
    contentType.startsWith("application/json")
  );
}
