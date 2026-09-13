<script setup>
import { onMounted, onBeforeUnmount } from 'vue';

const props = defineProps({
  loaderUrl: { type: String, required: true },
  apiKey:    { type: String, required: true },
  position:  { type: String, default: null },
  color:     { type: String, default: null },
});

onMounted(() => {
  if (document.getElementById('augnovo-loader')) return;
  const s = document.createElement('script');
  s.id = 'augnovo-loader';
  s.src = props.loaderUrl;
  s.setAttribute('data-key', props.apiKey);
  if (props.position) s.setAttribute('data-position', props.position);
  if (props.color)    s.setAttribute('data-color', props.color);
  document.body.appendChild(s);
});

onBeforeUnmount(() => {
  document.getElementById('augnovo-loader')?.remove();
  document.getElementById('__augnovo_launcher')?.remove();
  document.getElementById('__augnovo_bubble')?.remove();
});
</script>

<template><!-- renders nothing, side-effect only --></template>
