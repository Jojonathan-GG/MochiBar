import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

import { DashboardApp } from "@/components/dashboard/DashboardApp";
import { PillApp } from "@/components/pill/PillApp";
import { isTauri } from "@/lib/tauri";

type WindowView = "pill" | "dashboard";

/**
 * Resolves which experience to render. Each Tauri window loads the same
 * `index.html`; the window label decides between the tiny overlay pill and
 * the full dashboard. In a plain browser tab `?window=pill` previews the pill.
 */
function resolveView(): WindowView {
  if (isTauri()) {
    try {
      return getCurrentWindow().label === "pill" ? "pill" : "dashboard";
    } catch {
      return "dashboard";
    }
  }
  if (typeof window !== "undefined") {
    const query = new URLSearchParams(window.location.search).get("window");
    if (query === "pill") return "pill";
  }
  return "dashboard";
}

export function App() {
  const [view, setView] = useState<WindowView>(() => resolveView());

  useEffect(() => {
    setView(resolveView());
  }, []);

  return view === "pill" ? <PillApp /> : <DashboardApp />;
}
