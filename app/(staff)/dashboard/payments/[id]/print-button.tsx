"use client";

export function PrintButton() {
  return (
    <button className="h-10 rounded border border-[#cbd4ce] px-4 text-sm font-semibold text-[#34483d] print:hidden" onClick={() => window.print()} type="button">
      Print receipt
    </button>
  );
}
