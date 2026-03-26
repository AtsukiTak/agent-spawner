export interface Logger {
  info(entry: Record<string, unknown>): void;
  error(entry: Record<string, unknown>): void;
}

function write(level: "info" | "error", entry: Record<string, unknown>): void {
  const record = {
    level,
    timestamp: new Date().toISOString(),
    ...entry,
  };

  const line = JSON.stringify(record);
  if (level === "error") {
    console.error(line);
    return;
  }

  console.log(line);
}

export const logger: Logger = {
  info(entry) {
    write("info", entry);
  },
  error(entry) {
    write("error", entry);
  },
};
