import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Slider } from "../Slider";

afterEach(cleanup);

describe("Slider", () => {
  it("links label to range input via generated id and notifies change/commit", () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();

    render(
      <Slider
        label="Luminosité"
        value={50}
        min={0}
        max={100}
        onChange={onChange}
        onCommit={onCommit}
      />,
    );

    const input = screen.getByLabelText("Luminosité") as HTMLInputElement;
    expect(input.type).toBe("range");
    expect(input.value).toBe("50");

    fireEvent.change(input, { target: { value: "75" } });
    expect(onChange).toHaveBeenCalledWith(75);

    fireEvent.pointerUp(input);
    expect(onCommit).toHaveBeenCalledTimes(1);

    fireEvent.keyUp(input, { key: "ArrowRight" });
    expect(onCommit).toHaveBeenCalledTimes(2);
  });
});
