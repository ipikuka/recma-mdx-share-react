/* eslint-disable @typescript-eslint/no-require-imports */
const { useId } = require("react");
const { jsx } = require("react/jsx-runtime");

module.exports = function Common() {
  return jsx("b", { id: useId(), children: "common" });
};
