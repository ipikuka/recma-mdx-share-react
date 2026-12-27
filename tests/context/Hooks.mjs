import { useId, useState } from "react";
import { jsx, jsxs } from "react/jsx-runtime";

export default function Hooks({ children }) {
  return jsxs("b", { id: useId(), children: [children, jsx("i", { children: "!" })] });
}

export function Counter() {
  return jsx("b", { children: useState(0)[0] });
}
