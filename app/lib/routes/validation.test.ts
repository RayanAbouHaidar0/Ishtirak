import { describe, expect, it } from "vitest";
import {
  createRouteSchema,
  reorderRoutesSchema,
  routeIdSchema,
  updateRouteSchema,
} from "./validation";

describe("route validation", () => {
  it("normalizes route names and optional descriptions", () => {
    expect(
      createRouteSchema.parse({ name: "  North  ", description: "" })
    ).toEqual({ name: "North", description: null });
  });

  it("rejects invalid names and client-supplied server-owned fields", () => {
    expect(createRouteSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(
      createRouteSchema.safeParse({ name: "North", sortOrder: 1 }).success
    ).toBe(false);
    expect(
      createRouteSchema.safeParse({ name: "North", active: false }).success
    ).toBe(false);
    expect(
      createRouteSchema.safeParse({ name: "North", subscriberCount: 20 }).success
    ).toBe(false);
  });

  it("requires an actual editable field in a route update", () => {
    expect(
      updateRouteSchema.safeParse({ id: "f1e2d3c4-b5a6-4789-8abc-def012345678" })
        .success
    ).toBe(false);
  });

  it("requires unique UUIDs in a reorder request", () => {
    const id = "f1e2d3c4-b5a6-4789-8abc-def012345678";
    expect(routeIdSchema.safeParse({ id }).success).toBe(true);
    expect(reorderRoutesSchema.safeParse({ routeIds: [id, id] }).success).toBe(
      false
    );
  });
});