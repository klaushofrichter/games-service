#!/usr/bin/env node
// Compiles the guides of the website from their Markdown (D-513) into apps/cloud/public/site-docs.json. The image of the
// game service runs it while it is built (deploy/cloud.Dockerfile); a checkout doesn't need it, and doesn't keep the file.
import { readFile, writeFile } from "node:fs/promises";
import { compileDoc } from "../apps/cloud/src/site-docs-compile.ts";
import { COMPILED_DOCS, SITE_DOCS, docFile } from "../apps/cloud/src/site-docs.ts";

const docs = Object.fromEntries(await Promise.all(Object.keys(SITE_DOCS).map(async (path) => [path, compileDoc(path, await readFile(docFile(path), "utf8"))] as const)));
await writeFile(COMPILED_DOCS, JSON.stringify(docs));
console.log(`${Object.keys(docs).length} guides compiled`);
