import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/index.css";
import { StandaloneArcadeApp } from "./components/StandaloneArcadeApp";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <StandaloneArcadeApp />
  </StrictMode>
);
