<!-- AugnovoChat.vue — add <AugnovoChat /> to your App.vue -->
<script setup>
import { onMounted, onBeforeUnmount } from 'vue';
onMounted(() => {
  if (document.getElementById('augnovo-loader')) return;
  const s = document.createElement('script');
  s.id = 'augnovo-loader';
  s.src = 'https://help-desk.chat.augnovo.com/loader.js';
  s.setAttribute('data-key', 'febeb284e7a121330202eac4abf62fdbe821b9494f5b5bb577e628f8714e09a6c8f398c6295cba231923553724e95dd7');
  document.body.appendChild(s);
});
onBeforeUnmount(() => {
  document.getElementById('augnovo-loader')?.remove();
  document.getElementById('__augnovo_launcher')?.remove();
  document.getElementById('__augnovo_bubble')?.remove();
});
</script>
<template><!-- renders nothing --></template>
