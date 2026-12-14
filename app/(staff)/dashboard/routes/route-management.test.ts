import { describe, expect, it, vi } from "vitest";
import type { RouteView } from "@/app/lib/routes/service";
import { filterRoutes, moveRoute } from "./route-management";

vi.mock("@/app/actions/routes", () => ({
  activateRouteAction: vi.fn(),
  createRouteAction: vi.fn(),
  deactivateRouteAction: vi.fn(),
  deleteRouteAction: vi.fn(),
  reorderRoutesAction: vi.fn(),
  updateRouteAction: vi.fn(),
}));

function makeRoute(
  id: string,
  overrides: Partial<RouteView> = {}
): RouteView {
  return {
    id,
    name: `Route ${id}`,
    description: null,
    active: true,
    sortOrder: Number(id),
    subscriberCount: 0,
    ...overrides,
  };
}

describe("route management UI helpers", () => {
  it("searches route names and descriptions and applies active-status filters", () => {
    const routes = [
      makeRoute("1", { name: "North", description: "Generator A" }),
      makeRoute("2", {
        name: "South",
        description: "Generator B",
        active: false,
      }),
    ];

    expect(filterRoutes(routes, "generator b", "ALL").map((route) => route.id))
      .toEqual(["2"]);
    expect(filterRoutes(routes, "", "ACTIVE").map((route) => route.id))
      .toEqual(["1"]);
    expect(filterRoutes(routes, "north", "INACTIVE")).toEqual([]);
  });

  it("moves routes one position while preserving the original list", () => {
    const routes = [makeRoute("1"), makeRoute("2"), makeRoute("3")];

    expect(moveRoute(routes, "3", -1).map((route) => route.id)).toEqual([
      "1",
      "3",
      "2",
    ]);
    expect(routes.map((route) => route.id)).toEqual(["1", "2", "3"]);
    expect(moveRoute(routes, "1", -1)).toBe(routes);
  });
});
