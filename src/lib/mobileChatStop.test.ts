import { describe, expect, it, vi } from "vitest";
import { interruptCurrentTurn } from "../../apps/mobile/src/chatStop";

describe("mobile chat stop", () => {
  it("interrupts the current turn returned by a fresh paged read", async () => {
    const api = {
      thread: vi.fn().mockResolvedValue({ activeTurn: { id: "turn-current", status: "inProgress" }, turns: [] }),
      interrupt: vi.fn().mockResolvedValue(undefined),
    };
    expect(await interruptCurrentTurn(api, "thread-a")).toBe("turn-current");
    expect(api.thread).toHaveBeenCalledWith("thread-a", { limit: 10, unit: "items" });
    expect(api.interrupt).toHaveBeenCalledWith("thread-a", "turn-current");
  });

  it("does not interrupt a turn that has already finished", async () => {
    const api = { thread: vi.fn().mockResolvedValue({ activeTurn: null, turns: [] }), interrupt: vi.fn() };
    expect(await interruptCurrentTurn(api, "thread-a")).toBeNull();
    expect(api.interrupt).not.toHaveBeenCalled();
  });
});
