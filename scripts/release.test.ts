// Checks the version formats and the release jobs of .github/workflows/ci.yaml
// (openspec release-pipeline).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { androidVersionCode } from "./release.ts";

const here = dirname(fileURLToPath(import.meta.url));

describe("androidVersionCode", () => {
  it("gives major * 1,000,000 + minor * 1,000 + patch", () => {
    expect(androidVersionCode("1.2.3")).toBe(1_002_003);
    expect(androidVersionCode("0.1.0")).toBe(1_000);
    expect(androidVersionCode("12.999.999")).toBe(12_999_999);
  });

  it("gives a prerelease the code of its base version, and at least 1", () => {
    expect(androidVersionCode("0.2.0-pr.17.3")).toBe(2_000);
    expect(androidVersionCode("0.0.0-pr.17.3")).toBe(1);
    expect(androidVersionCode("0.0.0")).toBe(1);
  });

  it("refuses a part of 1,000 or more, a too large code and a version that is not semver", () => {
    expect(() => androidVersionCode("1.1000.0")).toThrow("below 1000");
    expect(() => androidVersionCode("1.0.1000")).toThrow("below 1000");
    expect(() => androidVersionCode("2101.0.0")).toThrow("too large");
    expect(() => androidVersionCode("v1.2.3")).toThrow("not a semver version");
    expect(() => androidVersionCode("1.2")).toThrow("not a semver version");
  });

  it("prints the code from the command line", () => {
    const out = execFileSync(
      process.execPath,
      [join(here, "release.ts"), "android-version-code", "1.2.3"],
      {
        encoding: "utf8",
      },
    );
    expect(out.trim()).toBe("1002003");
  });
});

type Job = {
  needs?: string | string[];
  if?: string;
  "runs-on": string;
  permissions?: Record<string, string>;
  steps: { run?: string; env?: Record<string, string> }[];
};

describe("the release jobs of ci.yaml", () => {
  const workflow = parse(readFileSync(join(here, "../.github/workflows/ci.yaml"), "utf8")) as {
    permissions: Record<string, string>;
    concurrency: { "cancel-in-progress": string };
    jobs: Record<string, Job>;
  };
  const { jobs } = workflow;
  const needs = (job: Job) => (typeof job.needs === "string" ? [job.needs] : (job.needs ?? []));

  it("gives contents: write only to the version and publish jobs", () => {
    expect(workflow.permissions).toEqual({ contents: "read" });
    const writers = Object.entries(jobs)
      .filter(([, job]) => job.permissions?.contents === "write")
      .map(([name]) => name);
    expect(writers.sort()).toEqual(["publish", "version"]);
  });

  it("makes CI OK wait for the 3 builds, and the publish wait for CI OK", () => {
    expect(needs(jobs["ci-ok"]!)).toEqual(
      expect.arrayContaining(["version", "build-mac", "build-linux", "build-android"]),
    );
    expect(needs(jobs.publish!)).toEqual(["version", "ci-ok"]);
    expect(jobs.publish!.if).toBe("needs.version.outputs.publish == 'true'");
    // No always(): a failed or skipped "CI OK" stops the publish.
    expect(jobs.publish!.if).not.toContain("always()");
  });

  it("builds only with a version, on the right runners", () => {
    for (const [name, runner] of [
      ["build-mac", "macos-latest"],
      ["build-linux", "ubuntu-latest"],
      ["build-android", "ubuntu-latest"],
    ] as const) {
      expect(needs(jobs[name]!)).toEqual(["version"]);
      expect(jobs[name]!.if).toBe("needs.version.outputs.version != ''");
      expect(jobs[name]!["runs-on"]).toBe(runner);
    }
  });

  it("publishes only from a push to main and never cancels a push to main", () => {
    const script = jobs.version!.steps.map((step) => step.run ?? "").join("\n");
    expect(script).toContain('if [ "$EVENT" = push ] && [ "$REF" = refs/heads/main ]; then');
    expect(script.match(/publish=true/g)).toHaveLength(1);
    expect(workflow.concurrency["cancel-in-progress"]).toBe(
      "${{ github.event_name == 'pull_request' }}",
    );
  });
});
