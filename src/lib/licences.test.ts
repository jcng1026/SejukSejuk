// NFR-9: only assets whose licence permits the use; ITF fonts via CDN; CREDITS.md.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

/** Licences that allow use and redistribution in a closed or open web app (SPDX ids). */
const PERMISSIVE = new Set(["MIT", "ISC", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "0BSD"]);
/** Weak copyleft, accepted for test tooling only: never bundled into the app (see CREDITS.md). */
const DEV_ONLY = new Set(["MPL-2.0"]);

function licenceOf(name: string): string {
  const manifest = JSON.parse(read(join("node_modules", name, "package.json"))) as {
    license?: string;
  };
  return manifest.license ?? "UNKNOWN";
}

describe("licences (NFR-9)", () => {
  const pkg = JSON.parse(read("package.json")) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };

  it("every runtime dependency has a permissive licence", () => {
    const refused = Object.keys(pkg.dependencies)
      .map((name) => `${name}: ${licenceOf(name)}`)
      .filter((entry) => !PERMISSIVE.has(entry.split(": ")[1]));
    expect(refused).toEqual([]);
  });

  it("dev tools are permissive too, or weak copyleft that never ships", () => {
    const refused = Object.keys(pkg.devDependencies)
      .map((name) => `${name}: ${licenceOf(name)}`)
      .filter((entry) => {
        const licence = entry.split(": ")[1];
        return !PERMISSIVE.has(licence) && !DEV_ONLY.has(licence);
      });
    expect(refused).toEqual([]);
  });

  it("commits no font files: the ITF font may not be redistributed, so it loads from Fontshare", () => {
    const tracked = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" }).split("\n");
    expect(tracked.filter((file) => /\.(woff2?|ttf|otf|eot)$/i.test(file))).toEqual([]);
    expect(read("src/app/layout.tsx")).toContain(
      "https://api.fontshare.com/v2/css?f[]=cabinet-grotesk",
    );
  });

  it("CREDITS.md records the ITF font as CDN-only, and every MPL dev tool", () => {
    const credits = read("CREDITS.md");
    expect(credits).toMatch(/Cabinet Grotesk.*ITF Free Font Licence.*Fontshare CDN only/);
    const mplTools = Object.keys(pkg.devDependencies).filter((name) =>
      DEV_ONLY.has(licenceOf(name)),
    );
    for (const name of mplTools) expect(credits).toContain(name);
  });
});
