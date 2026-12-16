import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SubscriptionDirectory } from "./subscription-directory";

vi.mock("@/app/actions/subscriptions", () => ({
  listSubscriptionsAction: vi.fn(),
}));

describe("subscription directory rendering", () => {
  it("shows a clear empty state", () => {
    const html = renderToStaticMarkup(
      <SubscriptionDirectory
        initialPage={{
          items: [],
          totalCount: 0,
          page: 1,
          pageSize: 25,
          totalPages: 1,
        }}
      />
    );

    expect(html).toContain("No subscriptions found");
    expect(html).toContain("Create a subscription to begin building the directory.");
  });

  it("shows the subscription price snapshot and status", () => {
    const html = renderToStaticMarkup(
      <SubscriptionDirectory
        initialPage={{
          items: [
            {
              id: "a1b2c3d4-e5f6-4789-8abc-def012345678",
              subscriberId: "f1e2d3c4-b5a6-4789-8abc-def012345678",
              accountNumber: "AC-100",
              subscriberName: "Subscriber Example",
              phone: "+961 70 123 456",
              routeName: "North",
              amperage: 15,
              monthlyPrice: "55.25",
              tariffMonth: "2026-12",
              startDate: "2026-12-01",
              status: "ACTIVE",
            },
          ],
          totalCount: 1,
          page: 1,
          pageSize: 25,
          totalPages: 1,
        }}
      />
    );

    expect(html).toContain("Subscriber Example");
    expect(html).toContain("15 A");
    expect(html).toContain("55.25");
    expect(html).toContain("ACTIVE");
  });
});
