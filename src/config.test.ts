import { describe, expect, it } from "vitest";
import { parseConfig } from "./config.js";

const validEnv = {
  DATABASE_URL: "postgresql://curador:curador@localhost:5432/curador",
  PORT: "8080",
  TMDB_READ_API_TOKEN: "token",
};

describe("config (FR-00)", () => {
  it("returns a typed config for valid variables", () => {
    expect(parseConfig(validEnv)).toEqual({
      DATABASE_URL: "postgresql://curador:curador@localhost:5432/curador",
      PORT: 8080,
      TMDB_READ_API_TOKEN: "token",
    });
  });

  it("uses port 3000 when PORT is not set", () => {
    const config = parseConfig({
      ...validEnv,
      PORT: undefined,
    });

    expect(config.PORT).toBe(3000);
  });

  it("fails and names the variable when DATABASE_URL is missing [AC2]", () => {
    expect(() => parseConfig({ PORT: "8080" })).toThrow(/DATABASE_URL/);
  });

  it("fails and names the variable when PORT is not a number [AC2]", () => {
    expect(() => parseConfig({ ...validEnv, PORT: "abc" })).toThrow(/PORT/);
  });

  it("fails when DATABASE_URL is not a Postgres URL [AC2]", () => {
    expect(() =>
      parseConfig({ ...validEnv, DATABASE_URL: "mysql://localhost/curador" }),
    ).toThrow(/DATABASE_URL/);
  });

  it("fails and names the variable when TMDB_READ_API_TOKEN is missing [AC2]", () => {
    expect(() =>
      parseConfig({ ...validEnv, TMDB_READ_API_TOKEN: undefined }),
    ).toThrow(/TMDB_READ_API_TOKEN/);
  });
});
