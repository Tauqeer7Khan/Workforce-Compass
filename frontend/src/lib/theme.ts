"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { HealthStatus } from "./types";

export type ThemeMode = "light" | "dark";

interface ThemeContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_KEY = "wc-theme";

function applyThemeClass(mode: ThemeMode): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", mode === "dark");
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>("light");

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        const initial: ThemeMode =
          saved === "light" || saved === "dark" ? saved : "light";
        setTheme(initial);
        applyThemeClass(initial);
      } catch {
        applyThemeClass("light");
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === "dark" ? "light" : "dark";
      applyThemeClass(next);
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage errors in restricted environments
      }
      return next;
    });
  }, []);

  return React.createElement(
    ThemeContext.Provider,
    { value: { theme, toggleTheme } },
    children
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return ctx;
}

export interface ChartColors {
  actual: string;
  forecast: string;
  reference: string;
  grid: string;
  axis: string;
  axisLabel: string;
  cursor: string;
  barCursor: string;
  areaStopColor: string;
  areaStartOpacity: number;
  areaEndOpacity: number;
  surface: string;
  doughnut: Record<HealthStatus, string>;
  modelRiskFill: string;
  modelRiskStroke: string;
  tooltipBg: string;
  tooltipText: string;
}

export function useChartColors(): ChartColors {
  const { theme } = useTheme();
  return useMemo(() => {
    const isDark = theme === "dark";
    return {
      actual: "#F97316",
      forecast: isDark ? "#FDBA74" : "#FB923C",
      reference: isDark ? "#A1A1AA" : "#64748B",
      grid: isDark ? "#27272A" : "#E2E8F0",
      axis: isDark ? "#A1A1AA" : "#64748B",
      axisLabel: isDark ? "#D4D4D8" : "#334155",
      cursor: isDark ? "#3F3F46" : "#CBD5E1",
      barCursor: isDark ? "rgb(255 255 255 / 0.04)" : "rgb(249 115 22 / 0.06)",
      areaStopColor: "#F97316",
      areaStartOpacity: isDark ? 0.22 : 0.18,
      areaEndOpacity: 0,
      surface: isDark ? "#111114" : "#FFFFFF",
      doughnut: {
        GREEN: isDark ? "#34D399" : "#10B981",
        AMBER: isDark ? "#FBBF24" : "#F59E0B",
        RED: isDark ? "#F87171" : "#EF4444",
      },
      modelRiskFill: isDark ? "rgb(249 115 22 / 0.22)" : "#FED7AA",
      modelRiskStroke: isDark ? "#FB923C" : "#EA580C",
      tooltipBg: isDark ? "#17171B" : "#FFFFFF",
      tooltipText: isDark ? "#F4F4F5" : "#0F172A",
    };
  }, [theme]);
}
