import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { RouteView } from "@/app/lib/routes/service";
import { RouteManagement } from "./route-management";

vi.mock("@/app/actions/routes", () => ({
  activateRouteAction: vi.fn(),
  createRouteAction: vi.fn(),
  deactivateRouteAction: vi.fn(),
  deleteRouteAction: vi.fn(),
  reorderRoutesAction: vi.fn(),
  updateRouteAction: vi.fn(),
}));

describe("route management view", () => {
  it("renders the empty routes state", () => {
    const html = renderToStaticMarkup(<RouteManagement initialRoutes={[]} />);

    expect(html).toContain("No routes configured");
    expect(html).toContain("Create route");
  });

  it("renders route details, subscriber count, and active status", () => {
    const route: RouteView = {
      id: "route-1",
      name: "North",
      description: "Northern generator",
      active: true,
      sortOrder: 1,
      subscriberCount: 7,
    };
    const html = renderToStaticMarkup(
      <RouteManagement initialRoutes={[route]} />
    );

    expect(html).toContain("North");
    expect(html).toContain("Northern generator");
    expect(html).toContain("7");
    expect(html).toContain("Active");
    expect(html).toContain("In use");
  });
});
