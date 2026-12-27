import type { LoadHookSync, ResolveHookSync } from "node:module";
import { pathToFileURL } from "node:url";
import { jest } from "@jest/globals";
import { compile } from "@mdx-js/mdx";
import dedent from "dedent";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";

import recmaMdxShareReact from "../src/index.js";
import { installHook, NAME } from "../src/hook.js";

type Native = {
  global: object;
  run: (
    code: string,
    runtime: object,
  ) => Promise<{ default: React.FC } & Record<string, never>>;
};

type State = {
  share: (runtime: object, specifiers: string[]) => void;
  exports: Record<string, Record<string, unknown>>;
};

const KEY = Symbol.for(NAME);
const store = globalThis as unknown as Record<symbol, State | undefined>;
const nodeModule = process.getBuiltinModule("node:module");
const baseUrl = pathToFileURL("./tests/main.mdx").href;
const native = nodeModule.createRequire(baseUrl)("./context/native.cjs") as Native;

// The React of the page is the one that Jest loads; Node.js loads another copy for the modules.
// Like in Server Components, some exports are missing.
const page: Record<string, unknown> = { ...React };
page["module.exports"] = React;
delete page.useState;
delete page.createContext;
delete page.Component;
delete page.StrictMode;

const runtime = {
  React: page,
  Fragment: jsxRuntime.Fragment,
  jsx: jsxRuntime.jsx,
  jsxs: jsxRuntime.jsxs,
  baseUrl,
};

async function render(source: string, recmaPlugins = [recmaMdxShareReact]) {
  const code = await compile(source, { outputFormat: "function-body", recmaPlugins });
  // Jest has its own global object
  Object.assign(native.global, { [KEY]: store[KEY] });
  const { default: Content } = await native.run(String(code), runtime);
  return renderToStaticMarkup(React.createElement(Content));
}

describe("the hook in the module loader of Node.js", () => {
  // ******************************************
  test("without the plugin, a component with a hook gets another React", async () => {
    // the query keeps this copy of the module apart from the other tests
    const source = `import Hooks from "./context/Hooks.mjs?without"\n\n<Hooks>hi</Hooks>`;

    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    await expect(render(source, [])).rejects.toThrow(/null \(reading 'useId'\)/);
    consoleError.mockRestore();
  });

  // ******************************************
  test("a component can use a hook and JSX", async () => {
    const source = `import Hooks from "./context/Hooks.mjs"\n\n<Hooks>hi</Hooks>`;

    expect(await render(source)).toMatch(/^<b id="[^"]+">hi<i>!<\/i><\/b>$/);
  });

  // ******************************************
  test("it works for nested, CommonJS and dynamically imported modules", async () => {
    const source = dedent`
      import Nested from "./context/Nested.mjs"
      import Common from "./context/Common.cjs"

      export const Dynamic = (await import("./context/Hooks.mjs")).default;

      <><Nested /><Common /><Dynamic>dynamic</Dynamic></>
    `;

    const html = await render(source);

    expect(html).toMatch(/<div><b id="[^"]+">nested<i>!<\/i><\/b><\/div>/);
    expect(html).toMatch(/<b id="[^"]+">common<\/b>/);
    expect(html).toMatch(/<b id="[^"]+">dynamic<i>!<\/i><\/b>/);
  });

  // ******************************************
  test("jsxDEV works although the page has no jsxDEV", async () => {
    const source = `import Development from "./context/Development.mjs"\n\n<Development />`;

    expect(await render(source)).toBe("<b>one</b><i>two</i>");
  });

  // ******************************************
  test("an export that the page lacks throws only when it is called", async () => {
    const source = `import { Counter } from "./context/Hooks.mjs"\n\n<Counter />`;

    await expect(render(source)).rejects.toThrow(
      "[recma-mdx-share-react] React.useState is not available here.",
    );
  });

  // ******************************************
  test("a module can check whether the page has createContext", async () => {
    const source = `import Context from "./context/Context.mjs"\n\n<Context />`;

    expect(await render(source)).toBe("<b>undefined undefined</b>");
  });

  // ******************************************
  test("other modules keep their own React", () => {
    const original = nodeModule.createRequire(baseUrl)("react") as typeof React;

    expect(original.useId).not.toBe(React.useId);
    expect(store[KEY]?.exports.react.useId).toBe(React.useId);
    // it is a symbol, so the original one works in the page
    expect(store[KEY]?.exports.react.StrictMode).toBe(React.StrictMode);
  });
});

describe("installHook", () => {
  const state = store[KEY];
  const getBuiltinModule = process.getBuiltinModule;

  beforeEach(() => {
    store[KEY] = undefined;
  });

  afterEach(() => {
    store[KEY] = state;
    process.getBuiltinModule = getBuiltinModule;
  });

  function capture() {
    const registerHooks = jest.fn();
    process.getBuiltinModule = (() => ({
      ...nodeModule,
      createRequire: nodeModule.createRequire,
      registerHooks,
    })) as unknown as typeof process.getBuiltinModule;
    installHook();
    installHook();
    expect(registerHooks).toHaveBeenCalledTimes(1);

    const { resolve, load } = registerHooks.mock.calls[0][0] as {
      resolve: ResolveHookSync;
      load: LoadHookSync;
    };

    return {
      state: store[KEY] as unknown as State,
      load,
      resolve: (specifier: string, parentURL?: string, url = specifier) =>
        resolve(specifier, { parentURL, conditions: ["import"], importAttributes: {} }, () => ({
          url,
        })),
    };
  }

  // ******************************************
  test("requires a Node.js version with registerHooks", () => {
    for (const value of [undefined, () => undefined, () => ({})]) {
      process.getBuiltinModule = value as unknown as typeof process.getBuiltinModule;
      expect(installHook).toThrow("The plugin requires Node.js 22.15 or later.");
    }
  });

  // ******************************************
  test("requires React in the runtime", () => {
    expect(() => capture().state.share({}, [])).toThrow('needs "React" in its first argument');
  });

  // ******************************************
  test("handles only the modules of MDX", () => {
    const { state, resolve, load } = capture();

    // before the first document
    expect(resolve("react", "file:///app/a.mjs", "file:///react.js").url).toBe(
      "file:///react.js",
    );

    state.share({ React: {}, baseUrl: "file:///content/a.mdx" }, [
      "./a.mjs",
      "/b.mjs",
      "file:///c d.mjs",
      "package",
    ]);

    for (const url of ["file:///content/a.mjs", "file:///b.mjs", "file:///c%20d.mjs"]) {
      expect(resolve(url).url).toBe(url);
      expect(resolve("react", url).url).toBe("recma-mdx-share-react:react?module");
    }

    const entry = "file:///node_modules/package/index.js";
    resolve("package", undefined, entry);
    expect(resolve("react/jsx-runtime", entry).url).toBe(
      "recma-mdx-share-react:react/jsx-runtime?module",
    );
    expect(resolve("react", "file:///app/a.mjs", "file:///react.js").url).toBe(
      "file:///react.js",
    );

    const next = { format: "module", source: "" };
    expect(load("file:///react.js", {} as never, () => next)).toBe(next);
  });

  // ******************************************
  test("works for a module without access to React, and in Server Components", () => {
    const { state, resolve } = capture();
    const internals = {};

    state.share(
      {
        React: {
          useId: 1,
          __SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: internals,
        },
        jsxDEV: 2,
      },
      ["file:///nowhere/a.mjs"],
    );
    resolve("react", "file:///nowhere/a.mjs");
    resolve("react/jsx-dev-runtime", "file:///nowhere/a.mjs");

    expect(state.exports.react.useId).toBe(1);
    expect(state.exports.react.useState).toBeUndefined();
    expect(
      state.exports.react.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE,
    ).toBe(internals);
    expect(state.exports["react/jsx-dev-runtime"].jsxDEV).toBe(2);
  });
});
