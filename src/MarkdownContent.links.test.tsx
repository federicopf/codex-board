// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { MarkdownContent } from "./MarkdownContent";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
afterEach(() => { cleanup(); vi.mocked(invoke).mockReset(); });

it("opens a localhost address in the desktop browser command", () => {
  vi.mocked(invoke).mockResolvedValue(undefined);
  render(<MarkdownContent>{"Preview: localhost:3000"}</MarkdownContent>);
  fireEvent.click(screen.getByRole("link", { name: "localhost:3000" }));
  expect(invoke).toHaveBeenCalledWith("open_external_url", { url: "http://localhost:3000" });
});

it("sends an APK link to Windows and offers a copy fallback", async () => {
  const url = "https://expo.dev/artifacts/eas/9gDE-p14b-Crzb7VQGo6RzjyTeTtASnodveDx2vJj1A.apk";
  vi.mocked(invoke).mockResolvedValue(undefined);
  render(<MarkdownContent>{`[Scarica l’APK 1.0.2](${url})`}</MarkdownContent>);
  fireEvent.click(screen.getByRole("link", { name: "Scarica l’APK 1.0.2" }));
  expect(invoke).toHaveBeenCalledWith("open_external_url", { url });
  await waitFor(() => expect(screen.getByRole("status").textContent).toContain("copy the link"));
  expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
});

it("opens a Windows file link as a local path", () => {
  vi.mocked(invoke).mockResolvedValue(undefined);
  render(<MarkdownContent>{"[Installer](file:///C:/Builds/Codex%20Board/setup.exe)"}</MarkdownContent>);
  fireEvent.click(screen.getByRole("link", { name: "Installer" }));
  expect(invoke).toHaveBeenCalledWith("open_local_path", { path: "C:\\Builds\\Codex Board\\setup.exe" });
});

it("shows the Windows open error instead of silently swallowing it", async () => {
  vi.mocked(invoke).mockRejectedValue("No browser is configured");
  render(<MarkdownContent>{"[Preview](http://localhost:3000)"}</MarkdownContent>);
  fireEvent.click(screen.getByRole("link", { name: "Preview" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("No browser is configured"));
});
