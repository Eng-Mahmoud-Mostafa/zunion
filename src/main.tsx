import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { installSuccessToasts } from "./utils/successToast";
import "./styles.css";
import { applySavedTheme } from "./components/ThemeToggle";

applySavedTheme();
installSuccessToasts();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
