<script>
  import Self from './Rich.svelte';

  let { value } = $props();

  // The template is one line, as `preserveWhitespace` would render its line breaks
</script>

<!-- oxfmt-ignore -->
{#if typeof value === 'string'}{value}{:else if Array.isArray(value)}{#each value as part}<Self value={part} />{/each}{:else}{#snippet inner()}<Self value={value.children} />{/snippet}{@render value.snippet(inner)}{/if}
