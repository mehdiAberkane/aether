import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { UiProvider, useUiStore } from "../uiStore";

afterEach(cleanup);

function UiProbe() {
  const {
    activePage,
    setActivePage,
    searchQuery,
    setSearchQuery,
    toasts,
    pushToast,
    dismissToast,
  } = useUiStore();

  return (
    <div>
      <span data-testid="page">{activePage}</span>
      <span data-testid="query">{searchQuery}</span>
      <span data-testid="toasts-count">{toasts.length}</span>
      <button type="button" onClick={() => setActivePage("settings")}>
        go-settings
      </button>
      <button type="button" onClick={() => setSearchQuery("salon")}>
        set-query
      </button>
      <button
        type="button"
        onClick={() =>
          pushToast({
            severity: "success",
            title: "Toast test",
            durationMs: 0,
          })
        }
      >
        add-toast
      </button>
      {toasts[0] && (
        <button type="button" onClick={() => dismissToast(toasts[0].id)}>
          dismiss-first
        </button>
      )}
    </div>
  );
}

describe("uiStore", () => {
  it("manages navigation, search query and capped toast queue", () => {
    render(
      <UiProvider>
        <UiProbe />
      </UiProvider>,
    );

    expect(screen.getByTestId("page").textContent).toBe("dashboard");
    fireEvent.click(screen.getByText("go-settings"));
    expect(screen.getByTestId("page").textContent).toBe("settings");

    fireEvent.click(screen.getByText("set-query"));
    expect(screen.getByTestId("query").textContent).toBe("salon");

    for (let i = 0; i < 6; i += 1) {
      fireEvent.click(screen.getByText("add-toast"));
    }
    // File plafonnée à 4 toasts max (prev.slice(-3) + nouveau)
    expect(screen.getByTestId("toasts-count").textContent).toBe("4");

    fireEvent.click(screen.getByText("dismiss-first"));
    expect(screen.getByTestId("toasts-count").textContent).toBe("3");
  });
});
