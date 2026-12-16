import { Suspense } from "react";
import { UnauthorizedAccess } from "./unauthorized-content";

export default function UnauthorizedPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f3f6f3]" />}>
      <UnauthorizedAccess />
    </Suspense>
  );
}