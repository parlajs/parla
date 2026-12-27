# x18n-plugin-parla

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
