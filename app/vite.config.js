import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages serves this repo at /a-filer/, so the base path must match.
export default defineConfig({ plugins: [react()], base: "/a-filer/" });
