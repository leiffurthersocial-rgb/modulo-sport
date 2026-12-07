"use client";

import dynamic from "next/dynamic";
import { BootScreen } from "./menus/BootScreen";

/** The game is entirely client-side (WebGL, WebAudio, WASM physics). */
const App = dynamic(() => import("./App").then((m) => m.App), {
  ssr: false,
  loading: () => <BootScreen />,
});

export function ClientApp() {
  return <App />;
}
