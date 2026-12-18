import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "@fontsource-variable/inter";
import "@/styles/globals.css";

import AtomStoreProvider from "@/state/AtomStoreProvider";
import Navbar from "@/components/Navbar";
import Blackjack from "@/scene/blackjack/Blackjack";

const ROOT_ELEMENT_ID = "root";

const rootElement = document.getElementById(ROOT_ELEMENT_ID);
if (!rootElement) {
  throw new Error(`Missing #${ROOT_ELEMENT_ID} element`);
}

createRoot(rootElement).render(
  <StrictMode>
    <AtomStoreProvider>
      <Navbar />
      <main className="h-screen">
        <Blackjack />
      </main>
    </AtomStoreProvider>
  </StrictMode>,
);
