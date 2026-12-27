import { register } from "node:module";

// Registers the "@/..." path-alias resolver for the Node test runner.
register(new URL("./alias-resolver.mjs", import.meta.url));
