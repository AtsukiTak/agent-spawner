import { Webhooks } from "@octokit/webhooks";
import { describe, expect, it } from "vitest";

import { createGitHubWebhookHandler } from "../src/githubWebhook.js";
import {
  createHealthResponse,
  processGitHubWebhookRequest,
} from "../src/server.js";
import type { Logger } from "../src/logger.js";

const TEST_SECRET = "test-secret";

function createTestLogger() {
  const infoEntries: Record<string, unknown>[] = [];
  const errorEntries: Record<string, unknown>[] = [];

  const logger: Logger = {
    info(entry) {
      infoEntries.push(entry);
    },
    error(entry) {
      errorEntries.push(entry);
    },
  };

  return { logger, infoEntries, errorEntries };
}

async function signPayload(payload: string) {
  const webhooks = new Webhooks({ secret: TEST_SECRET });
  return webhooks.sign(payload);
}

describe("GitHub webhook server", () => {
  it("returns 200 and logs metadata for a valid webhook", async () => {
    const payload = JSON.stringify({
      action: "created",
      installation: { id: 42 },
      repository: { full_name: "octo/example" },
    });
    const signature = await signPayload(payload);
    const { logger, infoEntries, errorEntries } = createTestLogger();
    const webhookHandler = createGitHubWebhookHandler({
      secret: TEST_SECRET,
      logger,
    });

    const response = await processGitHubWebhookRequest(
      {
        contentType: "application/json",
        body: Buffer.from(payload, "utf8"),
        headers: {
          eventName: "installation",
          deliveryId: "delivery-123",
          signature,
        },
      },
      {
        webhookHandler,
        logger,
      },
    );

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({ ok: true });
    expect(errorEntries).toHaveLength(0);
    expect(infoEntries).toContainEqual({
      msg: "Received GitHub webhook",
      event: "installation",
      deliveryId: "delivery-123",
      action: "created",
      installationId: 42,
      repositoryFullName: "octo/example",
    });
  });

  it("returns 401 when the webhook signature is invalid", async () => {
    const payload = JSON.stringify({ action: "created" });
    const { logger, errorEntries } = createTestLogger();
    const webhookHandler = createGitHubWebhookHandler({
      secret: TEST_SECRET,
      logger,
    });

    const response = await processGitHubWebhookRequest(
      {
        contentType: "application/json",
        body: Buffer.from(payload, "utf8"),
        headers: {
          eventName: "installation",
          deliveryId: "delivery-401",
          signature: "sha256=invalid",
        },
      },
      {
        webhookHandler,
        logger,
      },
    );

    expect(response.statusCode).toBe(401);
    expect(response.body).toEqual({
      ok: false,
      error: "Invalid webhook signature",
    });
    expect(errorEntries).toHaveLength(1);
  });

  it("returns 400 when required GitHub headers are missing", async () => {
    const { logger } = createTestLogger();

    const response = await processGitHubWebhookRequest(
      {
        contentType: "application/json",
        body: Buffer.from(JSON.stringify({ action: "created" }), "utf8"),
        headers: {},
      },
      {
        webhookHandler: {
          receive() {
            return Promise.resolve();
          },
        },
        logger,
      },
    );

    expect(response.statusCode).toBe(400);
    expect(response.body).toEqual({
      ok: false,
      error: "Missing required GitHub webhook headers",
    });
  });

  it("returns 400 when the payload is not valid JSON", async () => {
    const payload = "{";
    const signature = await signPayload(payload);
    const { logger, errorEntries } = createTestLogger();
    const webhookHandler = createGitHubWebhookHandler({
      secret: TEST_SECRET,
      logger,
    });

    const response = await processGitHubWebhookRequest(
      {
        contentType: "application/json",
        body: Buffer.from(payload, "utf8"),
        headers: {
          eventName: "installation",
          deliveryId: "delivery-400",
          signature,
        },
      },
      {
        webhookHandler,
        logger,
      },
    );

    expect(response.statusCode).toBe(400);
    expect(response.body).toEqual({
      ok: false,
      error: "Invalid JSON payload",
    });
    expect(errorEntries).toHaveLength(1);
  });

  it("returns 200 for health checks", () => {
    const response = createHealthResponse();

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({ ok: true });
  });
});
