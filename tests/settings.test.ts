import { describe, expect, it } from "vitest";
import { migrateSettings, SETTINGS_VERSION, useSettings } from "@/stores/settingsStore";

describe("settings persistence", () => {
  it("defaults to the wide 110° FOV", () => {
    expect(useSettings.getState().fov).toBe(110);
  });

  it("migrates old default FOVs up but keeps custom ones", () => {
    expect(migrateSettings({ fov: 75 }, 1).fov).toBe(110);
    expect(migrateSettings({ fov: 90 }, 2).fov).toBe(110);
    expect(migrateSettings({ fov: 100 }, 2).fov).toBe(100);
    expect(migrateSettings({}, 0).fov).toBe(110);
    expect(migrateSettings({ fov: 90 }, SETTINGS_VERSION).fov).toBe(90); // current version: untouched
  });
});
