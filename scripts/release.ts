// The version formats of the release jobs (openspec release-pipeline). The job `version` of
// .github/workflows/ci.yaml computes one semver version; this script gives the other formats of it.
// Run: node scripts/release.ts android-version-code <version>
import { pathToFileURL } from "node:url";

/** One part of the version code: minor and patch must be below this value. */
const PART = 1_000;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/;

/**
 * The Android `versionCode` of a version: major * 1,000,000 + minor * 1,000 + patch, at least 1.
 * A prerelease gets the code of its base version.
 */
export function androidVersionCode(version: string): number {
  const match = SEMVER.exec(version);
  if (!match) throw new Error(`not a semver version: ${version}`);
  const [major, minor, patch] = [match[1], match[2], match[3]].map(Number) as [
    number,
    number,
    number,
  ];
  if (minor >= PART || patch >= PART) {
    throw new Error(`minor and patch must be below ${PART}: ${version}`);
  }
  const code = major * PART * PART + minor * PART + patch;
  // Android refuses a versionCode above 2,100,000,000.
  if (code > 2_100_000_000) throw new Error(`the version code is too large: ${version}`);
  return Math.max(1, code);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [command, version] = process.argv.slice(2);
  if (command !== "android-version-code" || !version) {
    console.error("usage: node scripts/release.ts android-version-code <version>");
    process.exit(2);
  }
  console.log(androidVersionCode(version));
}
