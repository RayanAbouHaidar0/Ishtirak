import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserRole } from "@/app/generated/prisma/enums";
import { getCurrentStaff } from "@/app/lib/auth/session";
import { logoutAction } from "@/app/actions/auth";
import {
  UnauthorizedAccess,
  UnauthorizedPageContent,
} from "./unauthorized-content";

vi.mock("next/cache", () => ({
  io: vi.fn(async () => {}),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));
vi.mock("@/app/lib/auth/session", () => ({
  getCurrentStaff: vi.fn(),
}));
vi.mock("@/app/actions/auth", () => ({
  logoutAction: vi.fn(),
}));

const staff = {
  id: "reader-1",
  name: "Reader User",
  email: "reader@example.com",
  role: UserRole.READER,
  sessionVersion: 0,
};

type TestElement = ReactElement<{
  action?: unknown;
  children?: ReactNode;
  href?: string;
}>;

function collectElements(node: ReactNode): TestElement[] {
  if (Array.isArray(node)) return node.flatMap(collectElements);
  if (!isValidElement(node)) return [];
  const element = node as TestElement;
  return [element, ...collectElements(element.props.children)];
}

describe("unauthorized access page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows an authenticated reader to reach the page without granting dashboard access", async () => {
    vi.mocked(getCurrentStaff).mockResolvedValue(staff);

    const page = await UnauthorizedAccess();

    expect(page.type).toBe(UnauthorizedPageContent);
    expect(page.props).toEqual({ staffName: staff.name, staffRole: UserRole.READER });
  });

  it("redirects signed-out visitors to login", async () => {
    vi.mocked(getCurrentStaff).mockResolvedValue(null);

    await expect(UnauthorizedAccess()).rejects.toThrow("REDIRECT:/login");
  });

  it.each([
    UserRole.OPERATOR,
    UserRole.OFFICE,
    UserRole.READER,
    UserRole.COLLECTOR,
  ])("renders the shared Sign Out action for %s", (role) => {
    const tree = UnauthorizedPageContent({ staffName: "Staff User", staffRole: role });
    const elements = collectElements(tree);
    const form = elements.find((element) => element.type === "form");
    const button = elements.find((element) => element.type === "button");

    expect(form?.props.action).toBe(logoutAction);
    expect(button?.props.children).toBe("Sign Out");
  });

  it("renders navigation only to pages the reader may access", () => {
    const tree = UnauthorizedPageContent({
      staffName: staff.name,
      staffRole: UserRole.READER,
    });
    const links = collectElements(tree)
      .filter((element) => element.type === "a")
      .map((element) => element.props.href);

    expect(links).toEqual(["/dashboard/readings"]);
  });

  it("offers office staff links back to their permitted workspace pages", () => {
    const tree = UnauthorizedPageContent({
      staffName: "Office User",
      staffRole: UserRole.OFFICE,
    });
    const links = collectElements(tree)
      .filter((element) => element.type === "a")
      .map((element) => element.props.href);

    expect(links).toEqual([
      "/dashboard",
      "/dashboard/subscribers",
      "/dashboard/subscriptions",
      "/dashboard/readings",
    ]);
  });
});
