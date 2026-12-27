import { Fragment, jsxDEV } from "react/jsx-dev-runtime";

export default function Development() {
  const children = [jsxDEV("b", { children: "one" }), jsxDEV("i", { children: "two" })];
  return jsxDEV(Fragment, { children }, undefined, true);
}
