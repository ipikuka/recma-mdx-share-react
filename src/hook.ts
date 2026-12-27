import type { LoadHookSync, ResolveHookSync } from "node:module";

export const NAME = "recma-mdx-share-react";

type Exports = Record<string, unknown>;

/** The first argument of the compiled source, provided by the tool that runs it. */
type Runtime = {
  React?: Exports;
  jsx?: Jsx;
  jsxs?: Jsx;
  jsxDEV?: unknown;
  Fragment?: unknown;
  baseUrl?: string | URL;
};

type Jsx = (type: unknown, props: unknown, key?: unknown) => unknown;

type State = {
  /** Called by the compiled source, just before its imports. */
  share: (runtime: Runtime, specifiers: string[]) => void;
  /** The exports of the shared modules, read by the generated modules. */
  exports: Record<string, Exports>;
};

const KEY = Symbol.for(NAME);
const REACT = "react";
const JSX_RUNTIMES = ["react/jsx-runtime", "react/jsx-dev-runtime"];

/** The names of React's private field in client and server environments. */
const CLIENT_INTERNALS = "__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE";
const SERVER_INTERNALS = "__SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE";

/** Resolves a specifier in the same way as the compiled source of MDX does. */
function resolveSpecifier(specifier: string, baseUrl?: string | URL): string {
  if (URL.canParse(specifier)) return new URL(specifier).href;
  if (/^\.{0,2}\//.test(specifier)) return new URL(specifier, baseUrl).href;
  return specifier;
}

function composeJsxRuntime({ jsx, jsxs, jsxDEV, Fragment }: Runtime): Exports {
  return {
    Fragment,
    jsx,
    jsxs,
    // React has no "jsxDEV" in production
    jsxDEV:
      jsxDEV ??
      ((type: unknown, props: unknown, key: unknown, isStatic: boolean) =>
        (isStatic ? jsxs : jsx)?.(type, props, key)),
  };
}

/**
 * Composes the exports of "react": the React of the page, and a function that throws for each
 * export that it lacks. For example, React has no "useState" in Server Components; without a
 * replacement, a module that only imports it could not be loaded. "createContext" is only
 * undefined, because libraries such as "react-icons" check it while they load.
 */
function composeReact(react: Exports, original: Exports): Exports {
  const exports: Exports = { ...react };

  // "react/compiler-runtime" reads the dispatcher from this field
  exports[CLIENT_INTERNALS] ??= react[SERVER_INTERNALS];

  for (const [name, value] of Object.entries(original)) {
    if (name in exports) continue;

    if (name === "createContext") {
      exports[name] = undefined;
      continue;
    }

    exports[name] =
      typeof value === "function"
        ? function () {
            throw new Error(
              `[${NAME}] React.${name} is not available here. If the page is a Server Component, add "use client" to the component that uses it, and bundle that component with your application instead of importing it from MDX.`,
            );
          }
        : value;
  }

  return exports;
}

/**
 *
 * installs the hook for the module loader of Node.js, once for each process;
 * it affects only the modules that MDX imports, and the modules that those import
 *
 */
export function installHook(): void {
  const store = globalThis as { [KEY]?: State };

  if (store[KEY]) return;

  // a bundler does not touch the module that is loaded in this way
  const nodeModule = globalThis.process?.getBuiltinModule?.("node:module");

  if (!nodeModule?.registerHooks) {
    throw new Error(`[${NAME}] The plugin requires Node.js 22.15 or later.`);
  }

  const { createRequire, registerHooks } = nodeModule;
  const modules = new Set<string>();
  const exports: State["exports"] = {};
  let runtime: (Runtime & { React: Exports }) | undefined;

  function share(current: Runtime, specifiers: string[]): void {
    const { React, baseUrl } = current;

    if (!React) {
      throw new Error(
        `[${NAME}] The compiled source needs "React" in its first argument. "next-mdx-remote-client" provides it.`,
      );
    }

    runtime = { ...current, React };
    specifiers.forEach((s) => modules.add(resolveSpecifier(s, baseUrl)));
  }

  const resolve: ResolveHookSync = (specifier, context, nextResolve) => {
    const { parentURL, conditions } = context;
    const isShared = parentURL !== undefined && modules.has(parentURL);

    if (runtime && isShared && (specifier === REACT || JSX_RUNTIMES.includes(specifier))) {
      const format = conditions.includes("require") ? "commonjs" : "module";

      if (specifier === REACT) {
        exports[REACT] ??= composeReact(runtime.React, loadOriginal(parentURL));
      } else {
        exports[specifier] ??= composeJsxRuntime(runtime);
      }

      return { url: `${NAME}:${specifier}?${format}`, format, shortCircuit: true };
    }

    const result = nextResolve(specifier, context);

    if (isShared || modules.has(specifier) || modules.has(result.url)) {
      modules.add(result.url);
    }

    return result;
  };

  const load: LoadHookSync = (url, context, nextLoad) => {
    if (!url.startsWith(`${NAME}:`)) return nextLoad(url, context);

    const [specifier, format] = url.slice(NAME.length + 1).split("?");
    const access = `globalThis[Symbol.for("${NAME}")].exports["${specifier}"]`;

    if (format === "commonjs") {
      return { format, shortCircuit: true, source: `module.exports = ${access};` };
    }

    // a namespace object can have the names "default" and "module.exports"
    const names = Object.keys(exports[specifier]).filter(
      (name) => name !== "default" && /^[\w$]+$/.test(name),
    );

    return {
      format: "module",
      shortCircuit: true,
      source: `const shared = ${access};\nexport default shared;\nexport const { ${names.join(", ")} } = shared;`,
    };
  };

  /** Loads the React that the module would get without the hook. */
  function loadOriginal(parentURL: string): Exports {
    try {
      // the parent of this request is not a module of MDX, so the hook does not handle it
      const require = createRequire(new URL("./recma-mdx-share-react.cjs", parentURL));
      return require(REACT) as Exports;
    } catch {
      // the module has no access to a "node_modules" folder with React
      return {};
    }
  }

  registerHooks({ resolve, load });
  store[KEY] = { share, exports };
}
