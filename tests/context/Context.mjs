import React, { Component, createContext } from "react";

// Libraries such as "react-icons" check it, because React has no context in Server Components.
const Color = React.createContext && React.createContext("red");

// The class can be defined, although a Server Component cannot render it.
export class Boundary extends Component {}

export default function Context() {
  return React.createElement("b", null, `${typeof createContext} ${String(Color)}`);
}
