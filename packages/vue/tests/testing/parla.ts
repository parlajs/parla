// The testing page's `test/parla.ts`, with its namespace listed rather than globbed.
import { mount } from '@vue/test-utils';
import type { GlobalMountOptions, VueWrapper } from '@vue/test-utils';
import { h } from 'vue';
import type { Component } from 'vue';

import { createParla, ParlaProvider } from '../../src/index.ts';
import type { Parla } from '../../src/index.ts';

import { catalog, checkout } from './namespaces.ts';

const parla = createParla({ catalog });
await parla.load([checkout]);

interface Options {
  readonly props?: Record<string, unknown>;
  readonly global?: GlobalMountOptions;
  /** A test's own instance. */
  readonly parla?: Parla;
}

/** Mounts `component` in a `<ParlaProvider>`, and returns its own wrapper. */
export const mountWithParla = (component: Component, options: Options = {}): VueWrapper =>
  mount(ParlaProvider, {
    props: { parla: options.parla ?? parla },
    slots: { default: () => h(component, options.props) },
    global: options.global ?? {},
  }).findComponent(component);
