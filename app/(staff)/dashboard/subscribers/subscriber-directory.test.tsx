import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SubscriberDirectory } from "./subscriber-directory";

vi.mock("@/app/actions/subscribers", () => ({
  listSubscribersAction: vi.fn(),
}));

describe("subscriber directory rendering", () => {
  it("shows the empty state when the directory has no subscribers", () => {
    const html = renderToStaticMarkup(
      <SubscriberDirectory
        initialPage={{
          items: [],
          totalCount: 0,
          page: 1,
          pageSize: 25,
          totalPages: 1,
        }}
        routes={[]}
      />
    );

    expect(html).toContain("No subscribers found");
    expect(html).toContain("Add a subscriber to begin building the directory.");
  });

  it("renders existing subscriber account data", () => {
    const html = renderToStaticMarkup(
      <SubscriberDirectory
        initialPage={{
          items: [
            {
              id: "b1c2d3e4-f5a6-4789-8abc-def012345678",
              accountNumber: "AC-100",
              name: "Subscriber Example",
              phone: "+961 70 123 456",
              address: "Main Street",
              routeId: "f1e2d3c4-b5a6-4789-8abc-def012345678",
              routeName: "North",
              routeActive: true,
              status: "ACTIVE",
            },
          ],
          totalCount: 1,
          page: 1,
          pageSize: 25,
          totalPages: 1,
        }}
        routes={[]}
      />
    );

    expect(html).toContain("AC-100");
    expect(html).toContain("Subscriber Example");
    expect(html).toContain("+961 70 123 456");
  });
});
