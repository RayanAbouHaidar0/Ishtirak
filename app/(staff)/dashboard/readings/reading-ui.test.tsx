import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type {
  ReadingPage,
  ReadingRouteOption,
  ReadingSubscriberOption,
} from "@/app/lib/readings/service";
import { ReadingDirectory } from "./reading-directory";
import { ReadingForm } from "./reading-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/app/actions/readings", () => ({
  createReadingAction: vi.fn(),
  listReadingsAction: vi.fn(),
}));

const routes: ReadingRouteOption[] = [
  { id: "b1c2d3e4-f5a6-4789-8abc-def012345678", name: "North" },
];
const subscribers: ReadingSubscriberOption[] = [
  {
    id: "f1e2d3c4-b5a6-4789-8abc-def012345678",
    accountNumber: "AC-100",
    name: "Subscriber Example",
    routeName: "North",
  },
];
const emptyPage: ReadingPage = {
  items: [],
  totalCount: 0,
  page: 1,
  pageSize: 25,
  totalPages: 1,
};

describe("reading management UI", () => {
  it("renders filters and a helpful empty state for the directory", () => {
    const markup = renderToStaticMarkup(
      <ReadingDirectory initialPage={emptyPage} routes={routes} />
    );

    expect(markup).toContain("Search subscribers");
    expect(markup).toContain("Filter by route");
    expect(markup).toContain("Filter by billing month");
    expect(markup).toContain("No readings found");
  });

  it("renders the reading form with readings, dates, and notes fields", () => {
    const markup = renderToStaticMarkup(
      <ReadingForm subscribers={subscribers} today="2026-12-19" />
    );

    expect(markup).toContain('name="subscriberId"');
    expect(markup).toContain('name="billingMonth"');
    expect(markup).toContain('name="readingDate"');
    expect(markup).toContain('name="previousReading"');
    expect(markup).toContain('name="currentReading"');
    expect(markup).toContain('name="notes"');
    expect(markup).toContain("Record reading");
  });
});
