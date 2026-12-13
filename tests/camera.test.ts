import { describe, expect, it } from "vitest";
import { CameraEffects } from "@/game/core/CameraEffects";
import { useSettings } from "@/stores/settingsStore";

describe("impact frames", () => {
  it("freezes time briefly on a punch, then snaps back", () => {
    CameraEffects.clear();
    CameraEffects.punch(1);
    CameraEffects.update(1 / 60);
    expect(CameraEffects.timeScale).toBeLessThan(0.1);
    expect(CameraEffects.punchAmount).toBeGreaterThan(0.5);
    const until = performance.now() + 150;
    while (performance.now() < until) {
      /* wait out the hit-stop */
    }
    for (let i = 0; i < 12; i++) CameraEffects.update(1 / 60);
    expect(CameraEffects.timeScale).toBeGreaterThan(0.9);
    expect(CameraEffects.punchAmount).toBeLessThan(0.5);
  });

  it("does nothing with Reduced Motion on", () => {
    CameraEffects.clear();
    useSettings.setState({ reducedMotion: true });
    CameraEffects.punch(1);
    CameraEffects.update(1 / 60);
    expect(CameraEffects.timeScale).toBeGreaterThan(0.9);
    useSettings.setState({ reducedMotion: false });
  });
});
