<script setup lang="ts">
import { onMounted, ref } from 'vue';

const props = defineProps<{ exclude?: string; include?: string }>();
const who = ref('');
const ready = ref(false);

onMounted(async () => {
  await import('@sigport/elements/define');
  ready.value = true;
});

function onSignIn(event: Event) {
  const account = (event as CustomEvent).detail.account;
  who.value = `Signed in as ${account.pubkey.slice(0, 12)}… (${account.type})`;
}
</script>

<template>
  <div class="sigport-demo">
    <sigport-signin
      v-if="ready"
      app-name="sigport docs"
      namespace="sigport-docs"
      :exclude="props.exclude"
      :include="props.include"
      @sigport-signin="onSignIn"
      @sigport-signout="who = ''"
    ></sigport-signin>
    <p v-if="who" class="who">{{ who }}</p>
  </div>
</template>

<style scoped>
.sigport-demo { display: grid; justify-items: center; gap: 12px; padding: 32px 16px; margin: 16px 0; border-radius: 16px; background: var(--vp-c-bg-soft); }
.who { margin: 0; font-family: var(--vp-font-family-mono); font-size: 13px; }
</style>
