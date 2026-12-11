import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { Hero } from "@/components/Hero";
import "@/style.css";

const openApp = () => window.location.assign("/app/");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Hero address={null} onConnect={openApp} />
  </StrictMode>,
);
