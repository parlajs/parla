<svelte:options preserveWhitespace={false} />

<script>
  import Self from './Rich.svelte';

  let { value } = $props();
</script>

{#if typeof value === 'string'}
  {value}
{:else if Array.isArray(value)}
  {#each value as part}<Self value={part} />{/each}
{:else}
  {#snippet inner()}<Self value={value.children} />{/snippet}
  {@render value.snippet(inner)}
{/if}
