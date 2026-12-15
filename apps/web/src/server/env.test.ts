import { describe, expect, it } from "vitest";
import {
  readAnthropicEnv,
  readChatSigningEnv,
  readErrorReportingEnv,
  readChatLimitEnv,
  readJobMatchEnv,
  readMcpLimitEnv,
  readRateLimitEnv,
  readServerEnv,
} from "./env";

// Fictitious values: tests never see a real connection string.
const valid = "postgresql://reader:not-a-real-secret@db.example.com/portfolio?sslmode=verify-full";

describe("readServerEnv", () => {
  it("returns the database url when it is a postgres url", () => {
    expect(readServerEnv({ DATABASE_URL: valid })).toEqual({ DATABASE_URL: valid });
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["not a postgres url", "https://db.example.com/portfolio"],
  ])("names the variable when it is %s", (_case, value) => {
    expect(() => readServerEnv({ DATABASE_URL: value })).toThrow(
      "Missing or invalid environment variables: DATABASE_URL.",
    );
  });

  it("never puts the value in the error", () => {
    const leaky = "mysql://reader:not-a-real-secret@db.example.com/portfolio";
    expect(() => readServerEnv({ DATABASE_URL: leaky })).toThrow(/^(?!.*not-a-real-secret)/s);
  });
});

describe("readRateLimitEnv", () => {
  const url = "https://example-12345.upstash.io";
  const token = "not-a-real-token";

  it("returns the Upstash url and token", () => {
    expect(
      readRateLimitEnv({ UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token }),
    ).toEqual({
      UPSTASH_REDIS_REST_URL: url,
      UPSTASH_REDIS_REST_TOKEN: token,
    });
  });

  it.each([
    ["the url is missing", { UPSTASH_REDIS_REST_TOKEN: token }, "UPSTASH_REDIS_REST_URL"],
    [
      "the url is not https",
      { UPSTASH_REDIS_REST_URL: "http://example.upstash.io", UPSTASH_REDIS_REST_TOKEN: token },
      "UPSTASH_REDIS_REST_URL",
    ],
    [
      "the token is empty",
      { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: "" },
      "UPSTASH_REDIS_REST_TOKEN",
    ],
  ])("names the variable when %s", (_case, env, name) => {
    expect(() => readRateLimitEnv(env)).toThrow(
      `Missing or invalid environment variables: ${name}.`,
    );
  });

  it("never puts the token in the error", () => {
    expect(() =>
      readRateLimitEnv({ UPSTASH_REDIS_REST_URL: "not a url", UPSTASH_REDIS_REST_TOKEN: token }),
    ).toThrow(/^(?!.*not-a-real-token)/s);
  });
});

describe("readJobMatchEnv", () => {
  it.each([
    ["1", 1],
    ["40", 40],
    ["999999999", 999_999_999],
  ])("reads %s as a whole number", (value, expected) => {
    expect(readJobMatchEnv({ JOB_MATCH_GLOBAL_DAILY_LIMIT: value })).toEqual({
      JOB_MATCH_GLOBAL_DAILY_LIMIT: expected,
    });
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["zero", "0"],
    ["negative", "-5"],
    ["a fraction", "10.5"],
    ["in exponent form", "1e3"],
    ["padded", " 10"],
    ["with a leading zero", "010"],
    ["too large to be meant", "1000000000"],
    ["not a number", "many"],
  ])("names the variable when it is %s", (_case, value) => {
    expect(() => readJobMatchEnv({ JOB_MATCH_GLOBAL_DAILY_LIMIT: value })).toThrow(
      "Missing or invalid environment variables: JOB_MATCH_GLOBAL_DAILY_LIMIT.",
    );
  });

  it("never puts the value in the error", () => {
    expect(() => readJobMatchEnv({ JOB_MATCH_GLOBAL_DAILY_LIMIT: "424242x" })).toThrow(
      /^(?!.*424242)/s,
    );
  });
});

describe("readChatLimitEnv", () => {
  it("reads the chat's daily limit as a whole number", () => {
    expect(readChatLimitEnv({ CHAT_GLOBAL_DAILY_LIMIT: "300" })).toEqual({
      CHAT_GLOBAL_DAILY_LIMIT: 300,
    });
  });

  it.each([
    ["missing", undefined],
    ["zero", "0"],
    ["a fraction", "10.5"],
  ])("names the variable when it is %s, with the same rule as job match's", (_case, value) => {
    expect(() => readChatLimitEnv({ CHAT_GLOBAL_DAILY_LIMIT: value })).toThrow(
      "Missing or invalid environment variables: CHAT_GLOBAL_DAILY_LIMIT.",
    );
  });

  it("never reads job match's limit as the chat's", () => {
    expect(() => readChatLimitEnv({ JOB_MATCH_GLOBAL_DAILY_LIMIT: "300" })).toThrow(
      "CHAT_GLOBAL_DAILY_LIMIT",
    );
  });
});

describe("readMcpLimitEnv", () => {
  it("reads the MCP server's daily limit as a whole number", () => {
    expect(readMcpLimitEnv({ MCP_GLOBAL_DAILY_LIMIT: "2000" })).toEqual({
      MCP_GLOBAL_DAILY_LIMIT: 2000,
    });
  });

  it.each([
    ["missing", undefined],
    ["zero", "0"],
    ["a fraction", "10.5"],
    ["in exponent form", "1e3"],
  ])("names the variable when it is %s, with the same rule as the others", (_case, value) => {
    expect(() => readMcpLimitEnv({ MCP_GLOBAL_DAILY_LIMIT: value })).toThrow(
      "Missing or invalid environment variables: MCP_GLOBAL_DAILY_LIMIT.",
    );
  });

  it("never reads the chat's limit as the MCP server's", () => {
    expect(() => readMcpLimitEnv({ CHAT_GLOBAL_DAILY_LIMIT: "300" })).toThrow(
      "MCP_GLOBAL_DAILY_LIMIT",
    );
  });
});

describe("readAnthropicEnv", () => {
  // Fictitious: the prefix is the only thing the validation looks at.
  const key = "sk-ant-not-a-real-key";

  it("returns the key when it has the Anthropic prefix", () => {
    expect(readAnthropicEnv({ ANTHROPIC_API_KEY: key })).toEqual({ ANTHROPIC_API_KEY: key });
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["not an Anthropic key", "sk-openai-not-a-real-key"],
  ])("names the variable when it is %s", (_case, value) => {
    expect(() => readAnthropicEnv({ ANTHROPIC_API_KEY: value })).toThrow(
      "Missing or invalid environment variables: ANTHROPIC_API_KEY.",
    );
  });

  it("never puts the value in the error", () => {
    const leaky = "sk-openai-leaked-value-not-a-real-key";
    expect(() => readAnthropicEnv({ ANTHROPIC_API_KEY: leaky })).toThrow(/^(?!.*leaked-value)/s);
  });
});

describe("readChatSigningEnv", () => {
  // Fictitious keys built from fixed bytes: 32 bytes encode to 43 base64url characters.
  const bytes = Buffer.alloc(32, 7);
  const key = bytes.toString("base64url");

  it("decodes a 256-bit base64url key into its bytes", () => {
    const { CHAT_SIGNING_KEY } = readChatSigningEnv({ CHAT_SIGNING_KEY: key });
    expect(CHAT_SIGNING_KEY).toBeInstanceOf(Buffer);
    expect(CHAT_SIGNING_KEY.equals(bytes)).toBe(true);
  });

  it("accepts a longer key", () => {
    const long = Buffer.alloc(64, 9);
    const { CHAT_SIGNING_KEY } = readChatSigningEnv({
      CHAT_SIGNING_KEY: long.toString("base64url"),
    });
    expect(CHAT_SIGNING_KEY.equals(long)).toBe(true);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["shorter than 256 bits", Buffer.alloc(31, 7).toString("base64url")],
    ["standard base64 with + and /", `${"a".repeat(41)}+/`],
    ["padded with =", `${key}=`],
    ["surrounded by whitespace", ` ${key} `],
    ["a passphrase, not an encoded key", "correct horse battery staple, not a real key!"],
  ])("names the variable when it is %s", (_case, value) => {
    expect(() => readChatSigningEnv({ CHAT_SIGNING_KEY: value })).toThrow(
      "Missing or invalid environment variables: CHAT_SIGNING_KEY.",
    );
  });

  it("never puts the value in the error", () => {
    const leaky = "leaked-value-not-a-real-key";
    expect(() => readChatSigningEnv({ CHAT_SIGNING_KEY: leaky })).toThrow(/^(?!.*leaked-value)/s);
  });
});

describe("readErrorReportingEnv", () => {
  // Fictitious: the shape of a Sentry DSN in the EU region, with made-up ids.
  const dsn = "https://0123456789abcdef0123456789abcdef@o1234567.ingest.de.sentry.io/7654321";

  it("returns the DSN when it is an https url", () => {
    expect(readErrorReportingEnv({ SENTRY_DSN: dsn })).toEqual({ SENTRY_DSN: dsn });
  });

  it.each([
    ["missing", undefined],
    ["empty, as .env.example leaves it", ""],
  ])(
    "turns error reporting off when the DSN is %s, so CI and local runs send nothing",
    (_case, value) => {
      expect(readErrorReportingEnv({ SENTRY_DSN: value })).toEqual({ SENTRY_DSN: undefined });
    },
  );

  it.each([
    ["not a url", "not-a-real-dsn"],
    ["plain http", "http://0123@o1234567.ingest.de.sentry.io/7654321"],
  ])("names the variable when it is %s", (_case, value) => {
    expect(() => readErrorReportingEnv({ SENTRY_DSN: value })).toThrow(
      "Missing or invalid environment variables: SENTRY_DSN.",
    );
  });

  it("never puts the value in the error", () => {
    const leaky = "leaked-value-not-a-real-dsn";
    expect(() => readErrorReportingEnv({ SENTRY_DSN: leaky })).toThrow(/^(?!.*leaked-value)/s);
  });
});
