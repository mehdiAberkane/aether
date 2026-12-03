import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Modal } from "../Modal";

afterEach(cleanup);

describe("Modal", () => {
  it("does not render when closed", () => {
    render(
      <Modal open={false} title="Paramètres" onClose={() => {}}>
        <p>Contenu caché</p>
      </Modal>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders dialog with aria attributes and closes on Escape or close button", () => {
    const onClose = vi.fn();
    render(
      <Modal
        open
        title="Nouvelle scène"
        subtitle="Configurez les actions"
        onClose={onClose}
      >
        <button type="button">Action interne</button>
      </Modal>,
    );

    const dialog = screen.getByRole("dialog", { name: "Nouvelle scène" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByText("Configurez les actions")).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Fermer la fenêtre" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
