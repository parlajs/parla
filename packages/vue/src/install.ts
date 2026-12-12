import { checkInstance, parlaMessage } from '@parlajs/core/adapter';
import { inject, shallowRef, triggerRef } from 'vue';
import type { App, InjectionKey, ShallowRef } from 'vue';

import type { Parla } from './parla.ts';

/** Triggered on each locale switch. */
const PARLA: InjectionKey<Readonly<ShallowRef<Parla>>> = Symbol('parla');

/** What `app.use(parla)` runs. */
export function install(app: App, parla: Parla): void {
  checkInstance(parla);
  const instance = shallowRef(parla);
  let unsubscribe: (() => void) | undefined;
  const follow = (): void => {
    unsubscribe ??= parla.subscribe(() => {
      triggerRef(instance);
    });
    // For what read it before: a switch may have come first.
    triggerRef(instance);
  };
  const leave = (): void => {
    unsubscribe?.();
    unsubscribe = undefined;
  };
  app.provide(PARLA, instance);
  app.onUnmount(leave);
  if (app._container) {
    follow();
    return;
  }
  // Subscribes at mount, as Vue Router wraps `unmount`: a server's render never mounts nor unmounts.
  const mount = app.mount.bind(app);
  app.mount = (...args): ReturnType<App['mount']> => {
    follow();
    try {
      return mount(...args);
    } catch (error) {
      // An app that failed to mount is never unmounted.
      leave();
      throw error;
    }
  };
}

export function useInstance(): Readonly<ShallowRef<Parla>> {
  const instance = inject(PARLA, null);
  if (!instance) {
    throw new Error(parlaMessage('install it in the app: app.use(parla)'));
  }
  return instance;
}
