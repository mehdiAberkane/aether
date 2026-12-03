import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "../ErrorBoundary";

afterEach(cleanup);

function CrashingChild({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error("Boom de test");
  }
  return <p>Interface opérationnelle</p>;
}

describe("ErrorBoundary", () => {
  it("catches render errors and recovers when clicking Réessayer", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let shouldThrow = true;

    const { rerender } = render(
      <ErrorBoundary>
        <CrashingChild shouldThrow={shouldThrow} />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Boom de test")).toBeTruthy();

    shouldThrow = false;
    rerender(
      <ErrorBoundary>
        <CrashingChild shouldThrow={shouldThrow} />
      </ErrorBoundary>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(screen.getByText("Interface opérationnelle")).toBeTruthy();

    errorSpy.mockRestore();
  });
});
