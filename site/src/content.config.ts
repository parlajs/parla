import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema, i18nSchema } from '@astrojs/starlight/schema';
import { z } from 'astro/zod';
import { defineCollection } from 'astro:content';
import { blogSchema } from 'starlight-blog/schema';

export const collections = {
  docs: defineCollection({
    loader: docsLoader(),
    schema: docsSchema({
      // `badge`: the package's layer, shown beside the title
      extend: (context) => blogSchema(context).extend({ badge: z.string().optional() }),
    }),
  }),
  // Starlight reads it, and Astro 7 warns at an empty one: one entry that overrides no string.
  i18n: defineCollection({ loader: () => [{ id: 'en' }], schema: i18nSchema() }),
};
