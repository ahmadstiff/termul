import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "@/style.css";
import "./landing.css";

import { Docs } from "./Docs";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { Nav } from "./Nav";
import { Roles } from "./Roles";
import { Security } from "./Security";
import { Why } from "./Why";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Nav />
    <main>
      <Hero />
      <Why />
      <HowItWorks />
      <Roles />
      <Security />
      <Docs />
    </main>
  </StrictMode>,
);
