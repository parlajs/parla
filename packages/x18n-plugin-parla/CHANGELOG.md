# x18n-plugin-parla

## 0.2.0

### ✨ Features

- A namespace that `useParla` lists and never reads warns ([#367](https://github.com/parlajs/parla/pull/367) by [@marcalexiei](https://github.com/marcalexiei))

  As `unused-namespace` in `parla check --unused`, and as `parla-unused-namespace` in x18n.

  A hook's result read through a member other than `.t`, as one of your own may return `t` itself, now counts its namespaces as read whole, so none of their messages is reported unused.

### 📝 Docs

- The package descriptions say that Parla is an i18n library ([#366](https://github.com/parlajs/parla/pull/366) by [@marcalexiei](https://github.com/marcalexiei))

### 📦 Dependencies

- [`@parlajs/compiler@0.7.0`](https://github.com/parlajs/parla/releases/tag/%40parlajs%2Fcompiler%400.7.0)

## 0.1.2

### 🐛 Fixes

- An `import()` through an alias reaches only the namespace its file names ([#334](https://github.com/parlajs/parla/pull/334) by [@marcalexiei](https://github.com/marcalexiei))

  `import('@/pages/About')` hid every unused message; a path built at run time, ``import(`@/${page}`)``, still reaches any namespace.

- Accept `@x18n/core` 0.3 as a peer ([#335](https://github.com/parlajs/parla/pull/335) by [@marcalexiei](https://github.com/marcalexiei))

### 📝 Docs

- The license covers 2026 to present ([#330](https://github.com/parlajs/parla/pull/330) by [@marcalexiei](https://github.com/marcalexiei))

### 📦 Dependencies

- [`@parlajs/compiler@0.6.1`](https://github.com/parlajs/parla/releases/tag/%40parlajs%2Fcompiler%400.6.1)

## 0.1.1

### 📦 Dependencies

- [`@parlajs/compiler@0.6.0`](https://github.com/parlajs/parla/releases/tag/%40parlajs%2Fcompiler%400.6.0)

## 0.1.0

### ✨ Features

- First release, replacing `@parlajs/x18n-plugin` ([#291](https://github.com/parlajs/parla/pull/291) by [@marcalexiei](https://github.com/marcalexiei))

### 📦 Dependencies

- [`@parlajs/compiler@0.5.1`](https://github.com/parlajs/parla/releases/tag/%40parlajs%2Fcompiler%400.5.1)
