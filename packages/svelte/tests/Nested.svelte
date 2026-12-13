<script>
  import { Rich } from '../src/index.ts';

  let { t } = $props();
</script>

{#snippet b(children)}<b><Rich value={children} /></b>{/snippet}
{#snippet link(children)}<a href="/x"><Rich value={children} /></a>{/snippet}
{#snippet i(children)}<i><Rich value={children} /></i>{/snippet}

<p><Rich value={t.nested.hi({
  name: 'Ann',
  b: (children) => ({ snippet: b, children }),
  link: (children) => ({ snippet: link, children }),
  i: (children) => ({ snippet: i, children }),
})} /></p>
<p><Rich value={t.nested.hi({
  name: 'Ann',
  b: (children) => children,
  link: (children) => ({ snippet: link, children }),
  i: (children) => ({ snippet: i, children }),
})} /></p>
