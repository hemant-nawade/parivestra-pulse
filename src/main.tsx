import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, MemoryRouter } from "react-router-dom";
import { IS_ARTIFACT } from "./lib/env";
import { LIVE } from "./lib/supabase";
import { bootstrapLive } from "./lib/live";
import "./index.css";

async function start() {
  // Live mode: pehle Supabase se session + data, phir app (taaki saare modules real data ke saath load hon)
  if (LIVE) await bootstrapLive();
  const { default: App } = await import("./App");
  const { hydrateAuthStore } = await import("./pages/Admin/store");
  hydrateAuthStore();
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      {IS_ARTIFACT ? (
        <MemoryRouter initialEntries={["/"]}><App /></MemoryRouter>
      ) : (
        <BrowserRouter><App /></BrowserRouter>
      )}
    </React.StrictMode>
  );
}
start();
