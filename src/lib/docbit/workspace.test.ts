import assert from "node:assert/strict";
import test from "node:test";

import {
  INITIAL_WORKSPACE_NAVIGATION,
  WORKSPACE_NAVIGATION,
  legacyToolForNavigation,
  routeForLegacyTool,
} from "./workspace.ts";
import type { ToolId } from "./types.ts";

test("the V8 workspace exposes five direct destinations and no Analyze tab", () => {
  assert.deepEqual(WORKSPACE_NAVIGATION.map((destination) => destination.id), ["overview", "arrange", "clean", "calculate", "generate-pdf"]);
  assert.ok(!WORKSPACE_NAVIGATION.some((destination) => (destination.id as string) === "analyze"));
});

test("Overview routes summary and data tools into their own views", () => {
  assert.equal(routeForLegacyTool("overview").overviewView, "summary");
  assert.equal(routeForLegacyTool("columns").overviewView, "data");
  assert.equal(routeForLegacyTool("columns").primarySection, "overview");
});

test("Arrange, Clean and Calculate retain their distinct categories", () => {
  assert.equal(routeForLegacyTool("filter").organizeCategory, "arrange");
  assert.equal(routeForLegacyTool("sort").organizeCategory, "arrange");
  assert.equal(routeForLegacyTool("groups").organizeCategory, "arrange");
  assert.equal(routeForLegacyTool("clean").organizeCategory, "clean");
  assert.equal(routeForLegacyTool("formula").organizeCategory, "calculate");
});

test("legacy report routes to PDF Studio while column formatting stays in the data workspace", () => {
  assert.equal(routeForLegacyTool("report").primarySection, "pdf-report");
  assert.equal(routeForLegacyTool("format").primarySection, "overview");
  assert.equal(routeForLegacyTool("format").overviewView, "data");
});

test("each legacy tool has a valid compatibility route", () => {
  const tools: ToolId[] = ["overview", "columns", "filter", "sort", "clean", "formula", "groups", "format", "report"];
  for (const tool of tools) {
    const route = routeForLegacyTool(tool);
    assert.equal(route.tool, tool);
    assert.ok(["overview", "organize", "pdf-report"].includes(route.primarySection));
  }
});

test("initial navigation starts at Overview Summary", () => {
  assert.deepEqual(INITIAL_WORKSPACE_NAVIGATION, {
    primarySection: "overview",
    overviewView: "summary",
    organizeCategory: "arrange",
    pdfReportView: "generate",
  });
});

test("navigation resolves to a compatible legacy panel during migration", () => {
  assert.equal(legacyToolForNavigation({ ...INITIAL_WORKSPACE_NAVIGATION, primarySection: "overview", overviewView: "data" }), "columns");
  assert.equal(legacyToolForNavigation({ ...INITIAL_WORKSPACE_NAVIGATION, primarySection: "organize", organizeCategory: "clean" }), "clean");
  assert.equal(legacyToolForNavigation({ ...INITIAL_WORKSPACE_NAVIGATION, primarySection: "organize", organizeCategory: "calculate" }), "formula");
  assert.equal(legacyToolForNavigation({ ...INITIAL_WORKSPACE_NAVIGATION, primarySection: "pdf-report", pdfReportView: "generate" }), "report");
});


test("PDF Studio is the only PDF destination", () => {
  assert.equal(legacyToolForNavigation({ ...INITIAL_WORKSPACE_NAVIGATION, primarySection: "pdf-report", pdfReportView: "generate" }), "report");
});
