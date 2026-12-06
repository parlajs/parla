<script>
  import { useLocale } from '../src/index.ts';

  const locale = useLocale();
</script>

<s>{locale.pending ? 'pending' : String(locale.error?.message)}</s>
