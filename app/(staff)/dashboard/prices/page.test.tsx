import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import PriceManagementPage from "./page";

vi.mock("server-only", () => ({}));
vi.mock("@/app/actions/prices", () => ({ listPricesAction: vi.fn() }));
vi.mock("@/app/lib/auth/session", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/app/lib/auth/permissions", () => ({ hasPermission: vi.fn() }));
vi.mock("./price-form", () => ({ PriceForm: () => null }));
vi.mock("./tariff-create-form", () => ({ TariffCreateForm: () => null }));

describe("PriceManagementPage", () => {
  it("streams authenticated price data inside a Suspense boundary", () => {
    const page = PriceManagementPage();

    expect(page).not.toBeInstanceOf(Promise);
    expect(page).toMatchObject({
      type: Suspense,
      props: {
        fallback: expect.objectContaining({ type: expect.any(Function) }),
      },
    });
  });
});
