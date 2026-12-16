import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type {
  SubscriberRouteOption,
  SubscriberView,
} from "@/app/lib/subscribers/service";
import { SubscriberForm } from "./subscriber-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/app/actions/subscribers", () => ({
  createSubscriberAction: vi.fn(),
  updateSubscriberAction: vi.fn(),
}));

const routes: SubscriberRouteOption[] = [
  { id: "f1e2d3c4-b5a6-4789-8abc-def012345678", name: "North", active: true },
];

const subscriber: SubscriberView = {
  id: "b1e2d3c4-f5a6-4789-8abc-def012345678",
  accountNumber: "AC-100",
  name: "Subscriber Example",
  phone: "+961 70 123 456",
  address: "Main Street",
  notes: null,
  routeId: routes[0].id,
  routeName: "North",
  routeActive: true,
  planType: "METERED",
  amperage: null,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T03:04:05.000Z",
};

describe("SubscriberForm concurrency state", () => {
  it("renders a new subscriber form without edit identifiers or version tokens", () => {
    const markup = renderToStaticMarkup(<SubscriberForm routes={routes} />);

    expect(markup).toContain('name="routeId"');
    expect(markup).toContain("Metered");
    expect(markup).toContain("Fixed amperage");
    expect(markup).not.toContain('name="expectedUpdatedAt"');
    expect(markup).not.toContain('name="id"');
  });

  it("includes the expected timestamp only while editing an existing subscriber", () => {
    const markup = renderToStaticMarkup(
      <SubscriberForm routes={routes} subscriber={subscriber} />
    );

    expect(markup).toContain('name="expectedUpdatedAt"');
    expect(markup).toContain('value="2026-01-02T03:04:05.000Z"');
  });
});
