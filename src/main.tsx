import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, MemoryRouter } from "react-router-dom";
import { IS_ARTIFACT } from "./lib/env";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {IS_ARTIFACT ? (
      <MemoryRouter initialEntries={["/"]}><App /></MemoryRouter>
    ) : (
      <BrowserRouter><App /></BrowserRouter>
    )}
  </React.StrictMode>
);
