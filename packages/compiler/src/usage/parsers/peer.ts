/** A framework's compiler, an optional peer: imported where it is used, as an app installs it. */
export const importPeer = async (specifier: string): Promise<unknown> => import(specifier);
