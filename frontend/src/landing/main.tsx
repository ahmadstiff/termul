import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "@/style.css";
import "./landing.css";

import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { Nav } from "./Nav";
import { Why } from "./Why";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Nav />
    <main>
      <Hero />
      <Why />
      <HowItWorks />
    </main>
  </StrictMode>,
);
