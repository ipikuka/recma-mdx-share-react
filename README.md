# recma-mdx-share-react

**A robust Next.js newsletter `Next.js Weekly` is sponsoring me** 💖
[![NextjsWeekly banner](https://raw.githubusercontent.com/ipikuka/next-mdx-remote-client/main/assets/next-js-weekly.png)](https://nextjsweekly.com/)

A warm thanks 🙌 to [@ErfanEbrahimnia](https://github.com/ErfanEbrahimnia), [@avitorio](https://github.com/avitorio), [@recepkyk](https://github.com/recepkyk), and [@LSeaburg](https://github.com/LSeaburg) for the [support](https://github.com/sponsors/ipikuka) 💖

---

[![npm version][badge-npm-version]][url-npm-package]
[![npm downloads][badge-npm-download]][url-npm-package]
[![publish to npm][badge-publish-to-npm]][url-publish-github-actions]
[![code-coverage][badge-codecov]][url-codecov]
[![type-coverage][badge-type-coverage]][url-github-package]
[![typescript][badge-typescript]][url-typescript]
[![license][badge-license]][url-license]

This package is a **[unified][unified]** (**[recma][recma]**) plugin **that shares the React instance of the page with the components that MDX imports, so that they can use hooks and JSX.**

**[unified][unified]** is a project that transforms content with abstract syntax trees (ASTs) using the new parser **[micromark][micromark]**. **[recma][recma]** adds support for producing a javascript code by transforming **[esast][esast]** which stands for Ecma Script Abstract Syntax Tree (AST) that is used in production of compiled source for the **[MDX][MDX]**.

## When should I use this?

Use it if your MDX imports a component that Node.js loads, and not the bundler of your application. An example is an `.mjs` file that is stored next to your articles.

Such a component gets React from `node_modules`, but Next.js renders the page with its own copy of React. A hook works only in the copy that renders the page, so the page fails:

```
TypeError: Cannot read properties of null (reading 'useId')
```

**`recma-mdx-share-react`** gives the component the React of the page. You write the component as usual, with `import { useId } from "react"`. It also works for npm packages, and for components that import other components.

You do **not** need this plugin if the component is a part of your application. Bundle it instead: with `next-mdx-remote-client`, pass it in the `components` or `modules` option.

> [!NOTE]
> [`recma-mdx-import-react`](https://www.npmjs.com/package/recma-mdx-import-react) solves the same problem in another way: it passes React to the component as a prop, so the component must be written for it. It does not change how Node.js loads modules, and it works with older versions of Node.js.

**The tool you use should insert the `React` instance into the function construction arguments.**
+ **`next-mdx-remote-client`** provides it.
+ **`next-mdx-remote`** doesn't provide it, and it doesn't support import either.
+ **`@mdx-js/mdx`** doesn't provide it, but you can pass it to `run` yourself, see [the example](#with-mdx-jsmdx).

## Installation

This package is suitable for ESM only. In Node.js (version 22.15+), install with npm:

```bash
npm install recma-mdx-share-react
```

or

```bash
yarn add recma-mdx-share-react
```

## Usage

Both examples below are complete pages for the `app` router of Next.js. They render the same article:

```
my-blog/
├── app/page.tsx
└── content/
    ├── article.mdx
    └── Faq.mjs
```

**`content/article.mdx`** imports a component:

```mdx
import Faq from "./Faq.mjs"

# Shipping

<Faq question="How long does it take?">Two days.</Faq>
```

**`content/Faq.mjs`** is an ordinary component that uses a hook. Its JSX is already compiled, because Node.js cannot load `.jsx` or `.tsx` files:

```javascript
import { useId } from "react";
import { jsx, jsxs } from "react/jsx-runtime";

export default function Faq({ question, children }) {
  const id = useId();

  return jsxs("section", {
    "aria-labelledby": id,
    children: [jsx("h3", { id, children: question }), children],
  });
}
```

### With `next-mdx-remote-client`

Add the plugin to `recmaPlugins`, and set `baseUrl` to the real address of the article.

**`app/page.tsx`**

```tsx
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { MDXRemote } from "next-mdx-remote-client/rsc";
import recmaMdxShareReact from "recma-mdx-share-react";

export default async function Page() {
  const file = join(process.cwd(), "content/article.mdx");
  const source = await readFile(file, "utf8");

  return (
    <MDXRemote
      source={source}
      options={{
        mdxOptions: {
          baseUrl: pathToFileURL(file).href,
          recmaPlugins: [recmaMdxShareReact],
        },
      }}
    />
  );
}
```

### With `@mdx-js/mdx`

Use `compile` and `run`, and pass `React` to `run`. The `evaluate` function of `@mdx-js/mdx` does not work here, because it does not pass `React` on.

**`app/page.tsx`**

```tsx
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { compile, run } from "@mdx-js/mdx";
import recmaMdxShareReact from "recma-mdx-share-react";

export default async function Page() {
  const file = join(process.cwd(), "content/article.mdx");
  const source = await readFile(file, "utf8");

  const code = await compile(source, {
    outputFormat: "function-body",
    recmaPlugins: [recmaMdxShareReact],
  });

  const runtime = { ...jsxRuntime, React, baseUrl: pathToFileURL(file).href };
  const { default: Content } = await run(code, runtime);

  return <Content />;
}
```

### The result

Both pages render the following (the id can differ):

```html
<h1>Shipping</h1>
<section aria-labelledby="_S_1_">
  <h3 id="_S_1_">How long does it take?</h3>
  Two days.
</section>
```

Without the plugin, both pages fail with `Cannot read properties of null (reading 'useId')`.

## How does it work?

The plugin adds one statement to the `compiled source`, before the imports:

```diff
// ...
const {Fragment: _Fragment, jsx: _jsx, jsxs: _jsxs} = arguments[0];
// ...
+ globalThis[Symbol.for("recma-mdx-share-react")]?.share(arguments[0], ["./Faq.mjs"]);
const {default: Faq} = await import(_resolveDynamicMdxSpecifier("./Faq.mjs"));
// ...
```

The first time that it compiles an MDX with an import, it also installs a hook for the module loader of Node.js, with [`module.registerHooks`](https://nodejs.org/api/module.html#moduleregisterhooksoptions). There is nothing to set up.

When a module that MDX imports asks for one of the following, the hook gives it the one of the page:

| The module imports | It gets |
| --- | --- |
| `react` | the `React` of the page |
| `react/jsx-runtime` | `jsx`, `jsxs` and `Fragment` of the page |
| `react/jsx-dev-runtime` | `jsxDEV` and `Fragment` of the page; `jsx` and `jsxs` do the work in production, where React has no `jsxDEV` |

> [!IMPORTANT]
> The hook is active in the whole Node.js process, but it changes only the modules that MDX imports, and the modules that those import. The other modules of your application keep their own React.

## Limitations

- **`useState`, `useEffect` and `createContext` do not work in Server Components.** This is a rule of React. If a component calls a missing hook, the error tells you its name. `createContext` is `undefined`, as in every Server Component, so a library can check it before it uses it, as `react-icons` does. A component that calls it without a check fails with `createContext is not a function`. Add `"use client"` to such a component and bundle it with your application.
- **The first import of a module decides which React it gets**, because Node.js loads a module only once for each process. If a document without the plugin imports `./Faq.mjs` first, its hooks also fail later in a document with the plugin, until you restart the server. So use the plugin in every document that imports the same module. In the same way, a package that your application has already loaded without the bundler keeps the React that it got, and a package that MDX loads first keeps the React of the page.
- An `import` of `react` in the MDX document itself is not changed.
- It works only with the output format `function-body`, and only in Node.js. It has no effect on MDX that runs in the browser.

## Options

This plugin has no options.

## Syntax tree

This plugin only modifies the ESAST (Ecma Script Abstract Syntax Tree) as explained.

## Types

This package is fully typed with [TypeScript][url-typescript].

## Compatibility

This plugin works with `unified` version 11+ and Node.js version 22.15+. It is compatible with `mdx` version 3+.

## Security

MDX that has imports runs code on your server. Use this plugin only with MDX and components that you trust.

## My Plugins

I like to contribute the Unified / Remark / MDX ecosystem, so I recommend you to have a look my plugins.

### Support My Work ([become a sponsor](https://github.com/sponsors/ipikuka) 🚀)

If you find **`recma-mdx-share-react`** or any of my projects is useful and helpful, please consider supporting my work. Your sponsorship means a lot to me and keeps these projects alive and updated! 💖

My sponsors are going to be featured at the very top of the page and proudly displayed on my [Sponsor Wall](https://github.com/sponsors/ipikuka).

Thank you for supporting open source! 🙌

### My Remark Plugins

- [`remark-flexible-code-titles`](https://www.npmjs.com/package/remark-flexible-code-titles)
  – Remark plugin to add titles or/and containers for the code blocks with customizable properties
- [`remark-flexible-containers`](https://www.npmjs.com/package/remark-flexible-containers)
  – Remark plugin to add custom containers with customizable properties in markdown
- [`remark-flexible-paragraphs`](https://www.npmjs.com/package/remark-flexible-paragraphs)
  – Remark plugin to add custom paragraphs with customizable properties in markdown
- [`remark-flexible-markers`](https://www.npmjs.com/package/remark-flexible-markers)
  – Remark plugin to add custom `mark` element with customizable properties in markdown
- [`remark-flexible-toc`](https://www.npmjs.com/package/remark-flexible-toc)
  – Remark plugin to expose the table of contents via `vfile.data` or via an option reference
- [`remark-ins`](https://www.npmjs.com/package/remark-ins)
  – Remark plugin to add `ins` element in markdown
- [`remark-underline-u`](https://www.npmjs.com/package/remark-underline-u)
  – Remark plugin to add `u` element in markdown
- [`remark-guillemets`](https://www.npmjs.com/package/remark-guillemets)
  – Remark plugin to turn paired `<<` `>>` into guillemets `«` `»` with a customizable inner space, the same way in markdown and MDX
- [`remark-mdx-tolerant`](https://www.npmjs.com/package/remark-mdx-tolerant)
  – Remark plugin to tolerate the `<` sequences that can never be JSX (`<<`, `<=`, `<-`, `<3`), the unclosed `<br>` and `<hr>`, and optionally the custom id `{#id}` in MDX, instead of throwing an error
- [`remark-mdx-remove-esm`](https://www.npmjs.com/package/remark-mdx-remove-esm)
  – Remark plugin to remove import and/or export statements (mdxjsEsm)
- [`remark-mdx-remove-expressions`](https://www.npmjs.com/package/remark-mdx-remove-expressions)
  – Remark plugin to remove MDX expressions within curlybraces {} in MDX content

### My Rehype Plugins

- [`rehype-pre-language`](https://www.npmjs.com/package/rehype-pre-language)
  – Rehype plugin to add language information as a property to `pre` element
- [`rehype-code-meta`](https://www.npmjs.com/package/rehype-code-meta)
  – Rehype plugin to copy `code.data.meta` to `code.properties.metastring`
- [`rehype-highlight-code-lines`](https://www.npmjs.com/package/rehype-highlight-code-lines)
  – Rehype plugin to add line numbers to code blocks and allow highlighting of desired code lines
- [`rehype-image-toolkit`](https://www.npmjs.com/package/rehype-image-toolkit)
  – Rehype plugin to enhance Markdown image syntax `![]()` and Markdown/MDX media elements (`<img>`, `<audio>`, `<video>`) by auto-linking bracketed or parenthesized image URLs, wrapping them in `<figure>` with optional captions, unwrapping images/videos/audio from paragraph, parsing directives in title for styling and adding attributes, and dynamically converting images into `<video>` or `<audio>` elements based on file extension.
- [`rehype-flexible-slug`](https://www.npmjs.com/package/rehype-flexible-slug)
  – Rehype plugin to add IDs to headings with customizable prefixes
- [`rehype-flexible-toc`](https://www.npmjs.com/package/rehype-flexible-toc)
  – Rehype plugin to expose the table of contents via `vfile.data` or via an option reference

### My Recma Plugins

- [`recma-mdx-escape-missing-components`](https://www.npmjs.com/package/recma-mdx-escape-missing-components)
  – Recma plugin to set the default value `() => null` for the Components in MDX in case of missing or not provided so as not to throw an error
- [`recma-mdx-html-override`](https://www.npmjs.com/package/recma-mdx-html-override)
  – Recma plugin to allow selected raw HTML elements to be overridden via MDX components.
- [`recma-mdx-interpolate`](https://www.npmjs.com/package/recma-mdx-interpolate)
  – Recma plugin to enable interpolation of identifiers wrapped in curly braces within the `alt`, `src`, `href`, and `title` attributes of markdown link and image syntax in MDX.
- [`recma-mdx-change-props`](https://www.npmjs.com/package/recma-mdx-change-props)
  – Recma plugin to change the `props` parameter into the `_props` in the `function _createMdxContent(props) {/* */}` in the compiled source in order to be able to use `{props.foo}` like expressions. It is useful for the `next-mdx-remote` or `next-mdx-remote-client` users in `nextjs` applications.
- [`recma-mdx-change-imports`](https://www.npmjs.com/package/recma-mdx-change-imports)
  – Recma plugin to convert import declarations for assets and media with relative links into variable declarations with string URLs, enabling direct asset URL resolution in compiled MDX.
- [`recma-mdx-import-media`](https://www.npmjs.com/package/recma-mdx-import-media)
  – Recma plugin to turn media relative paths into import declarations for both markdown and html syntax in MDX.
- [`recma-mdx-import-react`](https://www.npmjs.com/package/recma-mdx-import-react)
  – Recma plugin to ensure getting `React` instance from the arguments and to make the runtime props `{React, jsx, jsxs, jsxDEV, Fragment}` is available in the dynamically imported components in the compiled source of MDX.
- [`recma-mdx-share-react`](https://www.npmjs.com/package/recma-mdx-share-react)
  – Recma plugin to share the React instance of the page with the components that MDX imports, so that they can use hooks and JSX.

### My Utilities and Unified Plugins

I also build low-level utilities and plugins for the Unified ecosystem that can be used across Remark, Rehype, Recma, and other unist-based abstract syntax trees (ASTs).

- [`unified-log-tree`](https://www.npmjs.com/package/unified-log-tree)
  – Unified plugin to log abstract syntax trees (ASTs) for debugging without mutating.
- [`unified-ast-transform`](https://www.npmjs.com/package/unified-ast-transform)
  – Utility to transform syntax trees with Unified-compatible transformers, without a processor.
- [`unified-mdx-expression-values`](https://www.npmjs.com/package/unified-mdx-expression-values)
  – Unified plugin wrapper to show the values of MDX expressions to the remark or rehype plugin it wraps, and to restore the expressions afterwards.
- [`unist-util-find-between`](https://www.npmjs.com/package/unist-util-find-between)
  – Unist utility to find the nodes between two nodes.
- [`hast-util-compose`](https://www.npmjs.com/package/hast-util-compose)
  – Hast utility to compose multiple independent trees into a single mutable tree without mutating the original trees.
- [`mdast-util-compose`](https://www.npmjs.com/package/mdast-util-compose)
  – Mdast utility to compose multiple independent trees into a single mutable tree without mutating the original trees.
- [`mdast-util-mdx-tolerant`](https://www.npmjs.com/package/mdast-util-mdx-tolerant)
  – Mdast utility to turn the tolerated MDX tokens into text and JSX element nodes, for `micromark-extension-mdx-tolerant`.
- [`micromark-extension-mdx-tolerant`](https://www.npmjs.com/package/micromark-extension-mdx-tolerant)
  – Micromark extension to parse the `<` sequences that can never be JSX (`<<`, `<=`, `<-`, `<3`) as text, the unclosed `<br>` and `<hr>` as JSX elements, and optionally the custom id `{#id}` as text in MDX.

## License

[MIT License](./LICENSE) © ipikuka

[unified]: https://github.com/unifiedjs/unified
[micromark]: https://github.com/micromark/micromark
[recma]: https://mdxjs.com/docs/extending-mdx/#list-of-plugins
[esast]: https://github.com/syntax-tree/esast
[estree]: https://github.com/estree/estree
[MDX]: https://mdxjs.com/

[badge-npm-version]: https://img.shields.io/npm/v/recma-mdx-share-react
[badge-npm-download]:https://img.shields.io/npm/dt/recma-mdx-share-react
[url-npm-package]: https://www.npmjs.com/package/recma-mdx-share-react
[url-github-package]: https://github.com/ipikuka/recma-mdx-share-react

[badge-license]: https://img.shields.io/github/license/ipikuka/recma-mdx-share-react
[url-license]: https://github.com/ipikuka/recma-mdx-share-react/blob/main/LICENSE

[badge-publish-to-npm]: https://github.com/ipikuka/recma-mdx-share-react/actions/workflows/publish.yml/badge.svg
[url-publish-github-actions]: https://github.com/ipikuka/recma-mdx-share-react/actions/workflows/publish.yml

[badge-typescript]: https://img.shields.io/npm/types/recma-mdx-share-react
[url-typescript]: https://www.typescriptlang.org/

[badge-codecov]: https://codecov.io/gh/ipikuka/recma-mdx-share-react/graph/badge.svg
[url-codecov]: https://codecov.io/gh/ipikuka/recma-mdx-share-react

[badge-type-coverage]: https://img.shields.io/badge/dynamic/json.svg?label=type-coverage&prefix=%E2%89%A5&suffix=%&query=$.typeCoverage.atLeast&uri=https%3A%2F%2Fraw.githubusercontent.com%2Fipikuka%2Frecma-mdx-share-react%2Fmaster%2Fpackage.json
