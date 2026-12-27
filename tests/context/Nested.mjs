import React from "react";
import Hooks from "./Hooks.mjs";

export default function Nested() {
  return React.createElement("div", null, React.createElement(Hooks, null, "nested"));
}
